import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/auth/session.dart';
import '../../../core/location/location.dart';
import '../../../core/photos/photo_taker.dart';
import '../../../core/storage/local_db.dart';
import '../collections/collections_repo.dart' show apiTime;
import '../savers/saver_directory.dart';

/// What the Admin fills in for a new saver. Phones are already in the
/// international form (+256...).
class RegistrationDraft {
  const RegistrationDraft({
    required this.fullName,
    required this.phone,
    required this.currencies,
    this.email,
    this.nationalId,
    this.area,
    this.nextOfKinName,
    this.nextOfKinPhone,
    this.nextOfKinRelationship,
  });

  factory RegistrationDraft.fromBody(Map<String, dynamic> b) =>
      RegistrationDraft(
        fullName: b['fullName'] as String,
        phone: b['phone'] as String,
        currencies: (b['currencies'] as List).cast<String>(),
        email: b['email'] as String?,
        nationalId: b['nationalId'] as String?,
        area: b['area'] as String?,
        nextOfKinName: b['nextOfKinName'] as String?,
        nextOfKinPhone: b['nextOfKinPhone'] as String?,
        nextOfKinRelationship: b['nextOfKinRelationship'] as String?,
      );

  final String fullName;
  final String phone;

  /// The first is the saver's preferred currency.
  final List<String> currencies;
  final String? email;
  final String? nationalId;
  final String? area;
  final String? nextOfKinName;
  final String? nextOfKinPhone;
  final String? nextOfKinRelationship;

  /// The body of POST /savers, leaving out what wasn't filled in.
  Map<String, dynamic> toBody() {
    String? filled(String? v) =>
        (v == null || v.trim().isEmpty) ? null : v.trim();
    return {
      'fullName': fullName.trim(),
      'phone': phone,
      'currencies': currencies,
      'preferredCurrency': currencies.first,
      'email': ?filled(email),
      'nationalId': ?filled(nationalId),
      'area': ?filled(area),
      'nextOfKinName': ?filled(nextOfKinName),
      'nextOfKinPhone': ?filled(nextOfKinPhone),
      'nextOfKinRelationship': ?filled(nextOfKinRelationship),
    };
  }
}

/// The server refused a registration while the Admin is still with the
/// saver (a phone number already in use, say). Nothing was kept: fix the
/// form and send it again.
class RegistrationRefused implements Exception {
  const RegistrationRefused(this.message);
  final String message;

  @override
  String toString() => message;
}

/// Where a code to confirm the saver's phone went.
class PhoneCodeSent {
  const PhoneCodeSent(this.sentTo);
  final String sentTo;
}

extension LocalRegistrationParts on LocalRegistration {
  RegistrationDraft get draft =>
      RegistrationDraft.fromBody(jsonDecode(body) as Map<String, dynamic>);

  /// The saver as the server returned them, once sent online.
  Map<String, dynamic>? get saver =>
      result == null ? null : jsonDecode(result!) as Map<String, dynamic>;

  /// The id to collect cash against: the real saver once sent, the
  /// stand-in before.
  String get collectId => saverId ?? localSaverId(key);

  bool get photosWaiting => photoPath != null || idPhotoPath != null;
}

/// Registers savers in the field.
///
/// Every registration is saved on the device first, with a stand-in saver
/// in the saver list so cash can be collected at once. It is sent straight
/// away with POST /savers; without a connection it waits and goes later
/// with POST /sync (ahead of collections), under the same idempotency key.
/// Photos go up once the server has given the saver an id.
class RegistrationsRepo {
  RegistrationsRepo(
    this._db,
    this._api,
    this._location,
    this._clock,
    this._directory,
    this._photos,
  );

  final LocalDb _db;
  final Dio _api;
  final LocationService _location;
  final DateTime Function() _clock;
  final SaverDirectory _directory;
  final PhotoTaker _photos;

  /// Saves the registration under [key] (made once by the form, so a
  /// second tap can't register the saver twice) and sends it.
  ///
  /// Kept on the device when the server can't be reached. Throws
  /// [RegistrationRefused], keeping nothing, when the server says no.
  /// [replacing] is a refused registration this one corrects: it is
  /// removed once this one is kept, its photos reused.
  Future<void> register({
    required String key,
    required RegistrationDraft draft,
    String? photoPath,
    String? idPhotoPath,
    String? replacing,
  }) async {
    final place = await _location.current();
    final registeredAt = _clock();
    final body = {
      ...draft.toBody(),
      'latitude': ?place?.latitude,
      'longitude': ?place?.longitude,
      'registeredAt': apiTime(registeredAt),
    };
    await _db.transaction(() async {
      await _db
          .into(_db.registrations)
          .insert(
            RegistrationsCompanion.insert(
              key: key,
              state: RegistrationState.waiting,
              fullName: draft.fullName.trim(),
              phone: draft.phone,
              body: jsonEncode(body),
              registeredAt: registeredAt,
              photoPath: Value(photoPath),
              idPhotoPath: Value(idPhotoPath),
            ),
          );
      await _directory.addStandIn(
        key: key,
        fullName: draft.fullName.trim(),
        phone: draft.phone,
        area: body['area'] as String?,
        currencies: draft.currencies,
      );
    });

    try {
      final res = await _api.post<Map<String, dynamic>>(
        '/savers',
        data: {'idempotencyKey': key, ...body},
      );
      await markSent(key, res.data!);
    } on DioException catch (e) {
      if (_refusedNow(e)) {
        await _forget(key);
        throw RegistrationRefused(
          apiErrorMessage(e, fallback: 'The registration was refused.'),
        );
      }
      // Offline, or the server had trouble: it waits on the device.
    }
    if (replacing != null) {
      await (_db.delete(
        _db.registrations,
      )..where((r) => r.key.equals(replacing))).go();
    }
    await uploadPhotos();
  }

  /// The server has the saver (online, or in a sync).
  Future<void> markSent(String key, Map<String, dynamic> saver) async {
    await _db.transaction(() async {
      await (_db.update(
        _db.registrations,
      )..where((r) => r.key.equals(key))).write(
        RegistrationsCompanion(
          state: const Value(RegistrationState.sent),
          saverId: Value(saver['id'] as String),
          customerNumber: Value(saver['customerNumber'] as String?),
          result: Value(jsonEncode(saver)),
          phoneVerified: Value(saver['phoneVerified'] == true),
          error: const Value(null),
        ),
      );
      await _directory.adopt(key, saver);
    });
  }

  /// The server refused it in a sync: it leaves the saver list, so no more
  /// cash is taken for a saver who won't exist.
  Future<void> markRefused(String key, String? error) =>
      _db.transaction(() async {
        await (_db.update(
          _db.registrations,
        )..where((r) => r.key.equals(key))).write(
          RegistrationsCompanion(
            state: const Value(RegistrationState.refused),
            error: Value(error),
          ),
        );
        await _directory.removeStandIn(key);
      });

  /// The server asked for it again later.
  Future<void> noteRetry(String key, String? error) =>
      (_db.update(_db.registrations)..where((r) => r.key.equals(key))).write(
        RegistrationsCompanion(error: Value(error)),
      );

  /// Waiting registrations, oldest first, as POST /sync items.
  Future<List<Map<String, dynamic>>> waitingItems(int limit) async {
    final rows =
        await (_db.select(_db.registrations)
              ..where((r) => r.state.equals(RegistrationState.waiting))
              ..orderBy([(r) => OrderingTerm.asc(r.registeredAt)])
              ..limit(limit))
            .get();
    return [
      for (final r in rows)
        {
          'type': 'saver_registration',
          'idempotencyKey': r.key,
          'data': jsonDecode(r.body),
        },
    ];
  }

  /// Uploads photos of savers the server now has. Stops at the first sign
  /// of no connection; a photo the server won't take is dropped, with the
  /// reason kept to show.
  Future<void> uploadPhotos() async {
    final rows =
        await (_db.select(_db.registrations)..where(
              (r) =>
                  r.state.equals(RegistrationState.sent) &
                  (r.photoPath.isNotNull() | r.idPhotoPath.isNotNull()),
            ))
            .get();
    for (final r in rows) {
      for (final (path, kind) in [
        (r.photoPath, 'photo'),
        (r.idPhotoPath, 'id-photo'),
      ]) {
        if (path == null) continue;
        String? problem;
        if (!File(path).existsSync()) {
          problem = 'The photo is no longer on this phone.';
        } else {
          try {
            await _api.put<void>(
              '/savers/${r.saverId}/$kind',
              data: FormData.fromMap({
                'file': await MultipartFile.fromFile(
                  path,
                  filename: '$kind.jpg',
                  contentType: DioMediaType('image', 'jpeg'),
                ),
              }),
            );
          } on DioException catch (e) {
            final status = e.response?.statusCode;
            if (status == null || status == 401 || status >= 500) return;
            problem = apiErrorMessage(e, fallback: 'The photo was refused.');
          }
        }
        await _photos.discard(path);
        await (_db.update(
          _db.registrations,
        )..where((x) => x.key.equals(r.key))).write(
          kind == 'photo'
              ? RegistrationsCompanion(
                  photoPath: const Value(null),
                  photoError: problem == null
                      ? const Value.absent()
                      : Value(problem),
                )
              : RegistrationsCompanion(
                  idPhotoPath: const Value(null),
                  photoError: problem == null
                      ? const Value.absent()
                      : Value(problem),
                ),
        );
      }
    }
  }

  /// Texts the saver a code to confirm their phone. Needs a connection and
  /// a registration the server has.
  Future<PhoneCodeSent> sendPhoneCode(String key) async {
    final r = await _row(key);
    final res = await _api.post<Map<String, dynamic>>(
      '/savers/${r.saverId}/phone-verification',
    );
    return PhoneCodeSent(res.data!['sentTo'] as String);
  }

  /// The code the saver read out. Throws a DioException when it's wrong.
  Future<void> confirmPhone(String key, String code) async {
    final r = await _row(key);
    await _api.post<void>(
      '/savers/${r.saverId}/phone-verification/confirm',
      data: {'code': code},
    );
    await markPhoneVerified(key);
  }

  Future<void> markPhoneVerified(String key) =>
      (_db.update(_db.registrations)..where((r) => r.key.equals(key))).write(
        const RegistrationsCompanion(phoneVerified: Value(true)),
      );

  /// Takes a refused registration off the phone, with its photos.
  Future<void> dismiss(String key) async {
    final r = await _rowOrNull(key);
    if (r == null || r.state != RegistrationState.refused) return;
    await _photos.discard(r.photoPath);
    await _photos.discard(r.idPhotoPath);
    await (_db.delete(_db.registrations)..where((x) => x.key.equals(key))).go();
  }

  Future<int> waitingCount() async {
    final n = _db.registrations.key.count();
    final row =
        await (_db.selectOnly(_db.registrations)
              ..addColumns([n])
              ..where(
                _db.registrations.state.equals(RegistrationState.waiting),
              ))
            .getSingle();
    return row.read(n) ?? 0;
  }

  /// Whether anything still has to go to the server: registrations, or
  /// photos of savers it has.
  Future<bool> hasWork() async {
    if (await waitingCount() > 0) return true;
    final photo =
        await (_db.select(_db.registrations)
              ..where(
                (r) =>
                    r.state.equals(RegistrationState.sent) &
                    (r.photoPath.isNotNull() | r.idPhotoPath.isNotNull()),
              )
              ..limit(1))
            .getSingleOrNull();
    return photo != null;
  }

  /// Registrations made today on this device, newest first, plus any still
  /// waiting or refused from earlier days.
  Stream<List<LocalRegistration>> watchRecent() {
    final now = _clock();
    final midnight = DateTime(now.year, now.month, now.day);
    return (_db.select(_db.registrations)
          ..where(
            (r) =>
                r.registeredAt.isBiggerOrEqualValue(midnight) |
                r.state.isNotValue(RegistrationState.sent),
          )
          ..orderBy([(r) => OrderingTerm.desc(r.registeredAt)]))
        .watch();
  }

  Stream<LocalRegistration?> watchOne(String key) => (_db.select(
    _db.registrations,
  )..where((r) => r.key.equals(key))).watchSingleOrNull();

  Future<LocalRegistration?> _rowOrNull(String key) => (_db.select(
    _db.registrations,
  )..where((r) => r.key.equals(key))).getSingleOrNull();

  Future<LocalRegistration> _row(String key) async => (await _rowOrNull(key))!;

  /// Removes a registration the server refused on the spot. Its photos stay
  /// with the form, to send again.
  Future<void> _forget(String key) => _db.transaction(() async {
    await (_db.delete(_db.registrations)..where((r) => r.key.equals(key))).go();
    await _directory.removeStandIn(key);
  });

  /// A clear no from the server, as opposed to trouble reaching it.
  static bool _refusedNow(DioException e) =>
      const {400, 403, 404, 409, 422}.contains(e.response?.statusCode);
}

final registrationsRepoProvider = Provider<RegistrationsRepo>(
  (ref) => RegistrationsRepo(
    ref.watch(localDbProvider),
    ref.watch(apiProvider),
    ref.watch(locationProvider),
    ref.watch(clockProvider),
    ref.watch(saverDirectoryProvider),
    ref.watch(photoTakerProvider),
  ),
);

final recentRegistrationsProvider = StreamProvider<List<LocalRegistration>>(
  (ref) => ref.watch(registrationsRepoProvider).watchRecent(),
);

final registrationProvider = StreamProvider.family<LocalRegistration?, String>(
  (ref, key) => ref.watch(registrationsRepoProvider).watchOne(key),
);
