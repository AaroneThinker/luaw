import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/local_db.dart';
import 'package:luaw/features/agent/collections/collections_repo.dart';
import 'package:luaw/features/agent/registrations/registrations_repo.dart';
import 'package:luaw/features/agent/savers/saver_directory.dart';

import '../../support/fake_server.dart';
import '../../support/harness.dart';

const key = '11111111-2222-4333-8444-555555555555';
const key2 = '66666666-7777-4888-8999-000000000000';

const grace = RegistrationDraft(
  fullName: '  Grace Namata ',
  phone: '+256701999888',
  currencies: ['UGX'],
  area: 'Kawempe',
  email: '',
  nationalId: '  ',
);

Map<String, dynamic> syncResult(
  String type,
  String key,
  String status, {
  Map<String, dynamic>? result,
  String? error,
}) => {
  'idempotencyKey': key,
  'type': type,
  'status': status,
  'result': ?result,
  'error': ?error,
};

Map<String, dynamic> syncReply(List<Map<String, dynamic>> results) => {
  'serverTime': '2026-12-25T07:31:00.000Z',
  'results': results,
};

void main() {
  late Harness h;
  late RegistrationsRepo repo;
  late Directory tmp;

  setUp(() async {
    h = Harness();
    h.server
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on('GET /sync/savers', Reply.ok(saversPage([saverItem()])));
    await h.container.read(saverDirectoryProvider).refresh();
    repo = h.container.read(registrationsRepoProvider);
    tmp = await Directory.systemTemp.createTemp('luaw_photos');
  });
  tearDown(() async {
    await h.dispose();
    await tmp.delete(recursive: true);
  });

  Future<String> photoFile(String name) async {
    final f = File('${tmp.path}/$name.jpg');
    await f.writeAsBytes([0xFF, 0xD8, 0xFF, 0xE0]);
    return f.path;
  }

  Future<LocalRegistration?> row(String k) => (h.db.select(
    h.db.registrations,
  )..where((r) => r.key.equals(k))).getSingleOrNull();

  SaverDirectory dir() => h.container.read(saverDirectoryProvider);

  group('draft', () {
    test('the body leaves out what was not filled in', () {
      expect(grace.toBody(), {
        'fullName': 'Grace Namata',
        'phone': '+256701999888',
        'currencies': ['UGX'],
        'preferredCurrency': 'UGX',
        'area': 'Kawempe',
      });
    });

    test('the first currency is the preferred one', () {
      const d = RegistrationDraft(
        fullName: 'A B',
        phone: '+256700000001',
        currencies: ['USD', 'UGX'],
      );
      expect(d.toBody()['preferredCurrency'], 'USD');
      expect(RegistrationDraft.fromBody(d.toBody()).currencies, ['USD', 'UGX']);
    });
  });

  group('online', () {
    test(
      'sends it at once, numbers the saver and uploads the photos',
      () async {
        final photo = await photoFile('p');
        final idPhoto = await photoFile('i');
        h.server
          ..on('POST /savers', Reply.ok(newSaverJson()))
          ..on('PUT /savers/saver-9/photo', const Reply.ok())
          ..on('PUT /savers/saver-9/id-photo', const Reply.ok());

        await repo.register(
          key: key,
          draft: grace,
          photoPath: photo,
          idPhotoPath: idPhoto,
        );

        final body = h.server.callsTo('POST /savers').single.body!;
        expect(body, {
          'idempotencyKey': key,
          'fullName': 'Grace Namata',
          'phone': '+256701999888',
          'currencies': ['UGX'],
          'preferredCurrency': 'UGX',
          'area': 'Kawempe',
          'latitude': 0.3476,
          'longitude': 32.5825,
          'registeredAt': apiTime(testNow),
        });

        final r = (await row(key))!;
        expect(r.state, RegistrationState.sent);
        expect(r.saverId, 'saver-9');
        expect(r.customerNumber, 'C000000009');
        expect(r.photosWaiting, isFalse);
        expect(h.fakes.photos.discarded, [photo, idPhoto]);
        expect(h.server.callsTo('PUT /savers/saver-9/photo').single.body, {
          'file': 'photo.jpg',
        });

        // The real saver is in the list; no stand-in.
        expect(await dir().withAccounts(localSaverId(key)), isNull);
        final saver = (await dir().withAccounts('saver-9'))!;
        expect(saver.saver.registrationKey, key);
        expect(saver.accounts.single.accountNumber, 'UGX-000000009');
      },
    );

    test('a clear no keeps nothing and says why', () async {
      h.server.on(
        'POST /savers',
        const Reply(409, {'message': 'This phone number is already in use'}),
      );

      await expectLater(
        repo.register(key: key, draft: grace),
        throwsA(
          isA<RegistrationRefused>().having(
            (e) => e.message,
            'message',
            'This phone number is already in use',
          ),
        ),
      );
      expect(await row(key), isNull);
      expect(await dir().withAccounts(localSaverId(key)), isNull);
    });

    test('a corrected registration replaces the refused one', () async {
      h.server.on('POST /savers', Reply.ok(newSaverJson()));
      await h.db
          .into(h.db.registrations)
          .insert(
            RegistrationsCompanion.insert(
              key: key2,
              state: RegistrationState.refused,
              fullName: 'Grace Namata',
              phone: '+256701999888',
              body: '{}',
              registeredAt: testNow,
            ),
          );

      await repo.register(key: key, draft: grace, replacing: key2);

      expect(await row(key2), isNull);
      expect((await row(key))!.state, RegistrationState.sent);
    });
  });

  group('offline', () {
    setUp(() => h.server.offline = true);

    test('kept on the phone, with a stand-in saver to collect from', () async {
      await repo.register(key: key, draft: grace);

      final r = (await row(key))!;
      expect(r.state, RegistrationState.waiting);
      expect(r.collectId, localSaverId(key));
      expect(await repo.waitingCount(), 1);

      final found = await dir().search('grace');
      expect(found.single.id, localSaverId(key));
      expect(await dir().byPhone('+256701999888'), isNotNull);
      final standIn = (await dir().withAccounts(localSaverId(key)))!;
      expect(standIn.accounts.single.id, localAccountId(key, 'UGX'));
      expect(standIn.accounts.single.accountNumber, 'New UGX account');
    });

    test('a sync sends the registration first, then its collection, and '
        'moves the collection to the real account', () async {
      final photo = await photoFile('p');
      await repo.register(key: key, draft: grace, photoPath: photo);
      final standIn = (await dir().withAccounts(localSaverId(key)))!;
      final collections = h.container.read(collectionsRepoProvider);
      final colKey = await collections.record(
        saver: standIn,
        account: standIn.accounts.single,
        amount: '20000',
      );
      // No POST /collections: there is no account id to send yet. It
      // tried the sync instead, which had no signal.
      expect(h.server.callsTo('POST /collections'), isEmpty);
      expect(h.server.callsTo('POST /sync'), hasLength(1));

      h.server
        ..offline = false
        ..on(
          'POST /sync',
          (Call c) => Reply.ok(
            syncReply([
              syncResult(
                'saver_registration',
                key,
                'ACCEPTED',
                result: newSaverJson(),
              ),
              syncResult(
                'collection',
                colKey,
                'ACCEPTED',
                result: receiptJson(amount: '20000'),
              ),
            ]),
          ),
        )
        ..on('PUT /savers/saver-9/photo', const Reply.ok());

      final outcome = await collections.sendWaiting();
      await repo.uploadPhotos();

      final items = h.server.callsTo('POST /sync').last.body!['items'] as List;
      expect(items, hasLength(2));
      expect(items[0]['type'], 'saver_registration');
      expect(items[0]['idempotencyKey'], key);
      expect((items[0]['data'] as Map)['phone'], '+256701999888');
      expect(items[1]['type'], 'collection');
      expect(items[1]['data'], {
        'saverKey': key,
        'currency': 'UGX',
        'amount': '20000',
        'collectedAt': apiTime(testNow),
        'latitude': 0.3476,
        'longitude': 32.5825,
      });
      expect(outcome.sent, 1);

      expect((await row(key))!.saverId, 'saver-9');
      final col = await (h.db.select(
        h.db.collections,
      )..where((c) => c.key.equals(colKey))).getSingle();
      expect(col.state, CollectionState.sent);
      expect(col.saverId, 'saver-9');
      expect(col.accountId, 'acc-saver-9-ugx');
      expect(col.accountNumber, 'UGX-000000009');
      expect(col.customerNumber, 'C000000009');
      expect(await dir().withAccounts(localSaverId(key)), isNull);
      expect(h.server.callsTo('PUT /savers/saver-9/photo'), hasLength(1));
    });

    test('refused in a sync: off the saver list, kept to show why', () async {
      final photo = await photoFile('p');
      await repo.register(key: key, draft: grace, photoPath: photo);
      h.server
        ..offline = false
        ..on(
          'POST /sync',
          Reply.ok(
            syncReply([
              syncResult(
                'saver_registration',
                key,
                'REJECTED',
                error: 'This phone number is already in use',
              ),
            ]),
          ),
        );

      await h.container.read(collectionsRepoProvider).sendWaiting();

      final r = (await row(key))!;
      expect(r.state, RegistrationState.refused);
      expect(r.error, 'This phone number is already in use');
      expect(await dir().withAccounts(localSaverId(key)), isNull);

      await repo.dismiss(key);
      expect(await row(key), isNull);
      expect(h.fakes.photos.discarded, [photo]);
    });

    test('asked to retry: waits, and the round stops', () async {
      await repo.register(key: key, draft: grace);
      h.server
        ..offline = false
        ..on(
          'POST /sync',
          Reply.ok(
            syncReply([
              syncResult(
                'saver_registration',
                key,
                'RETRY',
                error: 'Could not be saved right now',
              ),
            ]),
          ),
        );

      await h.container.read(collectionsRepoProvider).sendWaiting();

      expect(h.server.callsTo('POST /sync'), hasLength(1));
      final r = (await row(key))!;
      expect(r.state, RegistrationState.waiting);
      expect(r.error, 'Could not be saved right now');
      expect(await repo.hasWork(), isTrue);
    });

    test('the saver list download adopts a registration whose answer was '
        'lost', () async {
      await repo.register(key: key, draft: grace);
      h.server
        ..offline = false
        ..set(
          'GET /sync/savers',
          Reply.ok(
            saversPage([
              {...newSaverJson(), 'registrationKey': key},
            ]),
          ),
        );

      await dir().refresh();

      final r = (await row(key))!;
      expect(r.state, RegistrationState.sent);
      expect(r.saverId, 'saver-9');
      expect(await dir().withAccounts(localSaverId(key)), isNull);
      expect(await repo.waitingCount(), 0);
    });
  });

  group('photos', () {
    Future<void> registered({String? photo, String? idPhoto}) async {
      h.server.on('POST /savers', Reply.ok(newSaverJson()));
      h.server.offline = true;
      await repo.register(
        key: key,
        draft: grace,
        photoPath: photo,
        idPhotoPath: idPhoto,
      );
      h.server.offline = false;
      await repo.markSent(key, newSaverJson());
    }

    test('offline, they wait for the next try', () async {
      final photo = await photoFile('p');
      await registered(photo: photo);
      h.server.offline = true;

      await repo.uploadPhotos();

      expect((await row(key))!.photoPath, photo);
      expect(await repo.hasWork(), isTrue);
      expect(h.fakes.photos.discarded, isEmpty);
    });

    test('one the server refuses is dropped, with the reason', () async {
      final photo = await photoFile('p');
      await registered(photo: photo);
      h.server.on(
        'PUT /savers/saver-9/photo',
        const Reply(400, {'message': 'Send a JPEG, PNG or WebP image'}),
      );

      await repo.uploadPhotos();

      final r = (await row(key))!;
      expect(r.photoPath, isNull);
      expect(r.photoError, 'Send a JPEG, PNG or WebP image');
      expect(h.fakes.photos.discarded, [photo]);
    });

    test('a file that went missing is noted, not sent', () async {
      await registered(idPhoto: '${tmp.path}/gone.jpg');

      await repo.uploadPhotos();

      final r = (await row(key))!;
      expect(r.idPhotoPath, isNull);
      expect(r.photoError, 'The photo is no longer on this phone.');
      expect(h.server.callsTo('PUT /savers/saver-9/id-photo'), isEmpty);
    });
  });

  group('phone check', () {
    setUp(() async {
      h.server.on('POST /savers', Reply.ok(newSaverJson()));
      await repo.register(key: key, draft: grace);
    });

    test('texts a code, then confirms what the saver read out', () async {
      h.server
        ..on(
          'POST /savers/saver-9/phone-verification',
          const Reply.ok({
            'sentTo': '+256******888',
            'expiresAt': '2026-12-25T07:40:00.000Z',
          }),
        )
        ..on(
          'POST /savers/saver-9/phone-verification/confirm',
          const Reply.ok(),
        );

      final sent = await repo.sendPhoneCode(key);
      expect(sent.sentTo, '+256******888');

      await repo.confirmPhone(key, '123456');
      expect(
        h.server
            .callsTo('POST /savers/saver-9/phone-verification/confirm')
            .single
            .body,
        {'code': '123456'},
      );
      expect((await row(key))!.phoneVerified, isTrue);
    });
  });
}
