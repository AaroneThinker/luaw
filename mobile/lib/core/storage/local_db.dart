import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

part 'local_db.g.dart';

/// Savers the device keeps for finding people offline (GET /sync/savers).
/// No balances: they would be stale offline.
@DataClassName('LocalSaver')
class Savers extends Table {
  TextColumn get id => text()();
  TextColumn get status => text()();
  TextColumn get fullName => text()();
  TextColumn get phone => text().nullable()();
  TextColumn get customerNumber => text().nullable()();
  TextColumn get qrCode => text().nullable()();
  TextColumn get nfcCardUid => text().nullable()();
  TextColumn get area => text().nullable()();
  TextColumn get photoUrl => text().nullable()();
  TextColumn get registrationKey => text().nullable()();

  /// Name, phone digits, customer and account numbers, lower case: what the
  /// search box matches.
  TextColumn get searchText => text()();

  @override
  Set<Column> get primaryKey => {id};
}

@DataClassName('LocalAccount')
class SaverAccounts extends Table {
  TextColumn get id => text()();
  TextColumn get saverId => text()();
  TextColumn get accountNumber => text()();
  TextColumn get currency => text()();
  TextColumn get status => text()();

  @override
  Set<Column> get primaryKey => {id};
}

@DataClassName('LocalCurrency')
class Currencies extends Table {
  TextColumn get code => text()();
  TextColumn get name => text()();
  IntColumn get decimalPlaces => integer()();

  @override
  Set<Column> get primaryKey => {code};
}

/// Where a collection stands on this device.
abstract final class CollectionState {
  /// Saved here; not on the server yet.
  static const waiting = 'waiting';

  /// On the server; [LocalCollection.receipt] holds the receipt.
  static const sent = 'sent';

  /// The server refused it during a sync; [LocalCollection.error] says why.
  static const refused = 'refused';
}

/// Every collection recorded on this device: the offline queue and today's
/// list in one table. Saved before it is sent, so nothing is lost when the
/// network drops halfway.
@DataClassName('LocalCollection')
class Collections extends Table {
  /// The idempotency key sent to the API.
  TextColumn get key => text()();
  TextColumn get state => text()();
  TextColumn get saverId => text()();
  TextColumn get saverName => text()();
  TextColumn get customerNumber => text().nullable()();
  TextColumn get accountId => text()();
  TextColumn get accountNumber => text()();
  TextColumn get currency => text()();

  /// Plain, as the API takes it: "50000".
  TextColumn get amount => text()();
  DateTimeColumn get collectedAt => dateTime()();
  RealColumn get latitude => real().nullable()();
  RealColumn get longitude => real().nullable()();

  /// The API's receipt, as JSON.
  TextColumn get receipt => text().nullable()();
  TextColumn get error => text().nullable()();

  @override
  Set<Column> get primaryKey => {key};
}

/// Where a saver registration stands on this device.
abstract final class RegistrationState {
  /// Saved here; not on the server yet.
  static const waiting = 'waiting';

  /// On the server: [LocalRegistration.saverId] is the saver.
  static const sent = 'sent';

  /// The server refused it during a sync; [LocalRegistration.error] says why.
  static const refused = 'refused';
}

/// Savers registered in the field on this device. Like collections, saved
/// before they are sent. Until the server numbers the saver, a stand-in
/// saver with the same key is in [Savers], so cash can be collected at once.
@DataClassName('LocalRegistration')
class Registrations extends Table {
  /// The idempotency key sent to the API.
  TextColumn get key => text()();
  TextColumn get state => text()();
  TextColumn get fullName => text()();
  TextColumn get phone => text()();

  /// The body of POST /savers, as JSON, without the idempotency key.
  TextColumn get body => text()();
  DateTimeColumn get registeredAt => dateTime()();

  /// Once sent: the saver's id and customer number.
  TextColumn get saverId => text().nullable()();
  TextColumn get customerNumber => text().nullable()();

  /// Once sent: the saver as the API returned them, as JSON.
  TextColumn get result => text().nullable()();
  TextColumn get error => text().nullable()();

  /// Photos taken on this device and not uploaded yet.
  TextColumn get photoPath => text().nullable()();
  TextColumn get idPhotoPath => text().nullable()();

  /// Why a photo was refused, if one was.
  TextColumn get photoError => text().nullable()();
  BoolColumn get phoneVerified =>
      boolean().withDefault(const Constant(false))();

  @override
  Set<Column> get primaryKey => {key};
}

/// Small settings, such as when the saver list was last downloaded.
class KeyValues extends Table {
  TextColumn get key => text()();
  TextColumn get value => text()();

  @override
  Set<Column> get primaryKey => {key};
}

@DriftDatabase(
  tables: [
    Savers,
    SaverAccounts,
    Currencies,
    Collections,
    Registrations,
    KeyValues,
  ],
)
class LocalDb extends _$LocalDb {
  LocalDb([QueryExecutor? executor])
    : super(executor ?? driftDatabase(name: 'luaw'));

  /// 2: field registrations.
  @override
  int get schemaVersion => 2;

  @override
  MigrationStrategy get migration => MigrationStrategy(
    onUpgrade: (m, from, to) async {
      if (from < 2) await m.createTable(registrations);
    },
  );

  Future<String?> readValue(String key) async {
    final row = await (select(
      keyValues,
    )..where((t) => t.key.equals(key))).getSingleOrNull();
    return row?.value;
  }

  Future<void> writeValue(String key, String value) => into(
    keyValues,
  ).insertOnConflictUpdate(KeyValuesCompanion.insert(key: key, value: value));
}

/// Replaced in tests with an in-memory database.
final localDbProvider = Provider<LocalDb>((ref) {
  final db = LocalDb();
  ref.onDispose(db.close);
  return db;
});
