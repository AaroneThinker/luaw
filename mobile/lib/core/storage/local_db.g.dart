// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'local_db.dart';

// ignore_for_file: type=lint
class $SaversTable extends Savers with TableInfo<$SaversTable, LocalSaver> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $SaversTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _statusMeta = const VerificationMeta('status');
  @override
  late final GeneratedColumn<String> status = GeneratedColumn<String>(
    'status',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _fullNameMeta = const VerificationMeta(
    'fullName',
  );
  @override
  late final GeneratedColumn<String> fullName = GeneratedColumn<String>(
    'full_name',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _phoneMeta = const VerificationMeta('phone');
  @override
  late final GeneratedColumn<String> phone = GeneratedColumn<String>(
    'phone',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _customerNumberMeta = const VerificationMeta(
    'customerNumber',
  );
  @override
  late final GeneratedColumn<String> customerNumber = GeneratedColumn<String>(
    'customer_number',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _qrCodeMeta = const VerificationMeta('qrCode');
  @override
  late final GeneratedColumn<String> qrCode = GeneratedColumn<String>(
    'qr_code',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _nfcCardUidMeta = const VerificationMeta(
    'nfcCardUid',
  );
  @override
  late final GeneratedColumn<String> nfcCardUid = GeneratedColumn<String>(
    'nfc_card_uid',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _areaMeta = const VerificationMeta('area');
  @override
  late final GeneratedColumn<String> area = GeneratedColumn<String>(
    'area',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _photoUrlMeta = const VerificationMeta(
    'photoUrl',
  );
  @override
  late final GeneratedColumn<String> photoUrl = GeneratedColumn<String>(
    'photo_url',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _registrationKeyMeta = const VerificationMeta(
    'registrationKey',
  );
  @override
  late final GeneratedColumn<String> registrationKey = GeneratedColumn<String>(
    'registration_key',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _searchTextMeta = const VerificationMeta(
    'searchText',
  );
  @override
  late final GeneratedColumn<String> searchText = GeneratedColumn<String>(
    'search_text',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    status,
    fullName,
    phone,
    customerNumber,
    qrCode,
    nfcCardUid,
    area,
    photoUrl,
    registrationKey,
    searchText,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'savers';
  @override
  VerificationContext validateIntegrity(
    Insertable<LocalSaver> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('status')) {
      context.handle(
        _statusMeta,
        status.isAcceptableOrUnknown(data['status']!, _statusMeta),
      );
    } else if (isInserting) {
      context.missing(_statusMeta);
    }
    if (data.containsKey('full_name')) {
      context.handle(
        _fullNameMeta,
        fullName.isAcceptableOrUnknown(data['full_name']!, _fullNameMeta),
      );
    } else if (isInserting) {
      context.missing(_fullNameMeta);
    }
    if (data.containsKey('phone')) {
      context.handle(
        _phoneMeta,
        phone.isAcceptableOrUnknown(data['phone']!, _phoneMeta),
      );
    }
    if (data.containsKey('customer_number')) {
      context.handle(
        _customerNumberMeta,
        customerNumber.isAcceptableOrUnknown(
          data['customer_number']!,
          _customerNumberMeta,
        ),
      );
    }
    if (data.containsKey('qr_code')) {
      context.handle(
        _qrCodeMeta,
        qrCode.isAcceptableOrUnknown(data['qr_code']!, _qrCodeMeta),
      );
    }
    if (data.containsKey('nfc_card_uid')) {
      context.handle(
        _nfcCardUidMeta,
        nfcCardUid.isAcceptableOrUnknown(
          data['nfc_card_uid']!,
          _nfcCardUidMeta,
        ),
      );
    }
    if (data.containsKey('area')) {
      context.handle(
        _areaMeta,
        area.isAcceptableOrUnknown(data['area']!, _areaMeta),
      );
    }
    if (data.containsKey('photo_url')) {
      context.handle(
        _photoUrlMeta,
        photoUrl.isAcceptableOrUnknown(data['photo_url']!, _photoUrlMeta),
      );
    }
    if (data.containsKey('registration_key')) {
      context.handle(
        _registrationKeyMeta,
        registrationKey.isAcceptableOrUnknown(
          data['registration_key']!,
          _registrationKeyMeta,
        ),
      );
    }
    if (data.containsKey('search_text')) {
      context.handle(
        _searchTextMeta,
        searchText.isAcceptableOrUnknown(data['search_text']!, _searchTextMeta),
      );
    } else if (isInserting) {
      context.missing(_searchTextMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  LocalSaver map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LocalSaver(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      status: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}status'],
      )!,
      fullName: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}full_name'],
      )!,
      phone: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}phone'],
      ),
      customerNumber: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}customer_number'],
      ),
      qrCode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}qr_code'],
      ),
      nfcCardUid: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}nfc_card_uid'],
      ),
      area: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}area'],
      ),
      photoUrl: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}photo_url'],
      ),
      registrationKey: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}registration_key'],
      ),
      searchText: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}search_text'],
      )!,
    );
  }

  @override
  $SaversTable createAlias(String alias) {
    return $SaversTable(attachedDatabase, alias);
  }
}

class LocalSaver extends DataClass implements Insertable<LocalSaver> {
  final String id;
  final String status;
  final String fullName;
  final String? phone;
  final String? customerNumber;
  final String? qrCode;
  final String? nfcCardUid;
  final String? area;
  final String? photoUrl;
  final String? registrationKey;

  /// Name, phone digits, customer and account numbers, lower case: what the
  /// search box matches.
  final String searchText;
  const LocalSaver({
    required this.id,
    required this.status,
    required this.fullName,
    this.phone,
    this.customerNumber,
    this.qrCode,
    this.nfcCardUid,
    this.area,
    this.photoUrl,
    this.registrationKey,
    required this.searchText,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['status'] = Variable<String>(status);
    map['full_name'] = Variable<String>(fullName);
    if (!nullToAbsent || phone != null) {
      map['phone'] = Variable<String>(phone);
    }
    if (!nullToAbsent || customerNumber != null) {
      map['customer_number'] = Variable<String>(customerNumber);
    }
    if (!nullToAbsent || qrCode != null) {
      map['qr_code'] = Variable<String>(qrCode);
    }
    if (!nullToAbsent || nfcCardUid != null) {
      map['nfc_card_uid'] = Variable<String>(nfcCardUid);
    }
    if (!nullToAbsent || area != null) {
      map['area'] = Variable<String>(area);
    }
    if (!nullToAbsent || photoUrl != null) {
      map['photo_url'] = Variable<String>(photoUrl);
    }
    if (!nullToAbsent || registrationKey != null) {
      map['registration_key'] = Variable<String>(registrationKey);
    }
    map['search_text'] = Variable<String>(searchText);
    return map;
  }

  SaversCompanion toCompanion(bool nullToAbsent) {
    return SaversCompanion(
      id: Value(id),
      status: Value(status),
      fullName: Value(fullName),
      phone: phone == null && nullToAbsent
          ? const Value.absent()
          : Value(phone),
      customerNumber: customerNumber == null && nullToAbsent
          ? const Value.absent()
          : Value(customerNumber),
      qrCode: qrCode == null && nullToAbsent
          ? const Value.absent()
          : Value(qrCode),
      nfcCardUid: nfcCardUid == null && nullToAbsent
          ? const Value.absent()
          : Value(nfcCardUid),
      area: area == null && nullToAbsent ? const Value.absent() : Value(area),
      photoUrl: photoUrl == null && nullToAbsent
          ? const Value.absent()
          : Value(photoUrl),
      registrationKey: registrationKey == null && nullToAbsent
          ? const Value.absent()
          : Value(registrationKey),
      searchText: Value(searchText),
    );
  }

  factory LocalSaver.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LocalSaver(
      id: serializer.fromJson<String>(json['id']),
      status: serializer.fromJson<String>(json['status']),
      fullName: serializer.fromJson<String>(json['fullName']),
      phone: serializer.fromJson<String?>(json['phone']),
      customerNumber: serializer.fromJson<String?>(json['customerNumber']),
      qrCode: serializer.fromJson<String?>(json['qrCode']),
      nfcCardUid: serializer.fromJson<String?>(json['nfcCardUid']),
      area: serializer.fromJson<String?>(json['area']),
      photoUrl: serializer.fromJson<String?>(json['photoUrl']),
      registrationKey: serializer.fromJson<String?>(json['registrationKey']),
      searchText: serializer.fromJson<String>(json['searchText']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'status': serializer.toJson<String>(status),
      'fullName': serializer.toJson<String>(fullName),
      'phone': serializer.toJson<String?>(phone),
      'customerNumber': serializer.toJson<String?>(customerNumber),
      'qrCode': serializer.toJson<String?>(qrCode),
      'nfcCardUid': serializer.toJson<String?>(nfcCardUid),
      'area': serializer.toJson<String?>(area),
      'photoUrl': serializer.toJson<String?>(photoUrl),
      'registrationKey': serializer.toJson<String?>(registrationKey),
      'searchText': serializer.toJson<String>(searchText),
    };
  }

  LocalSaver copyWith({
    String? id,
    String? status,
    String? fullName,
    Value<String?> phone = const Value.absent(),
    Value<String?> customerNumber = const Value.absent(),
    Value<String?> qrCode = const Value.absent(),
    Value<String?> nfcCardUid = const Value.absent(),
    Value<String?> area = const Value.absent(),
    Value<String?> photoUrl = const Value.absent(),
    Value<String?> registrationKey = const Value.absent(),
    String? searchText,
  }) => LocalSaver(
    id: id ?? this.id,
    status: status ?? this.status,
    fullName: fullName ?? this.fullName,
    phone: phone.present ? phone.value : this.phone,
    customerNumber: customerNumber.present
        ? customerNumber.value
        : this.customerNumber,
    qrCode: qrCode.present ? qrCode.value : this.qrCode,
    nfcCardUid: nfcCardUid.present ? nfcCardUid.value : this.nfcCardUid,
    area: area.present ? area.value : this.area,
    photoUrl: photoUrl.present ? photoUrl.value : this.photoUrl,
    registrationKey: registrationKey.present
        ? registrationKey.value
        : this.registrationKey,
    searchText: searchText ?? this.searchText,
  );
  LocalSaver copyWithCompanion(SaversCompanion data) {
    return LocalSaver(
      id: data.id.present ? data.id.value : this.id,
      status: data.status.present ? data.status.value : this.status,
      fullName: data.fullName.present ? data.fullName.value : this.fullName,
      phone: data.phone.present ? data.phone.value : this.phone,
      customerNumber: data.customerNumber.present
          ? data.customerNumber.value
          : this.customerNumber,
      qrCode: data.qrCode.present ? data.qrCode.value : this.qrCode,
      nfcCardUid: data.nfcCardUid.present
          ? data.nfcCardUid.value
          : this.nfcCardUid,
      area: data.area.present ? data.area.value : this.area,
      photoUrl: data.photoUrl.present ? data.photoUrl.value : this.photoUrl,
      registrationKey: data.registrationKey.present
          ? data.registrationKey.value
          : this.registrationKey,
      searchText: data.searchText.present
          ? data.searchText.value
          : this.searchText,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LocalSaver(')
          ..write('id: $id, ')
          ..write('status: $status, ')
          ..write('fullName: $fullName, ')
          ..write('phone: $phone, ')
          ..write('customerNumber: $customerNumber, ')
          ..write('qrCode: $qrCode, ')
          ..write('nfcCardUid: $nfcCardUid, ')
          ..write('area: $area, ')
          ..write('photoUrl: $photoUrl, ')
          ..write('registrationKey: $registrationKey, ')
          ..write('searchText: $searchText')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    status,
    fullName,
    phone,
    customerNumber,
    qrCode,
    nfcCardUid,
    area,
    photoUrl,
    registrationKey,
    searchText,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LocalSaver &&
          other.id == this.id &&
          other.status == this.status &&
          other.fullName == this.fullName &&
          other.phone == this.phone &&
          other.customerNumber == this.customerNumber &&
          other.qrCode == this.qrCode &&
          other.nfcCardUid == this.nfcCardUid &&
          other.area == this.area &&
          other.photoUrl == this.photoUrl &&
          other.registrationKey == this.registrationKey &&
          other.searchText == this.searchText);
}

class SaversCompanion extends UpdateCompanion<LocalSaver> {
  final Value<String> id;
  final Value<String> status;
  final Value<String> fullName;
  final Value<String?> phone;
  final Value<String?> customerNumber;
  final Value<String?> qrCode;
  final Value<String?> nfcCardUid;
  final Value<String?> area;
  final Value<String?> photoUrl;
  final Value<String?> registrationKey;
  final Value<String> searchText;
  final Value<int> rowid;
  const SaversCompanion({
    this.id = const Value.absent(),
    this.status = const Value.absent(),
    this.fullName = const Value.absent(),
    this.phone = const Value.absent(),
    this.customerNumber = const Value.absent(),
    this.qrCode = const Value.absent(),
    this.nfcCardUid = const Value.absent(),
    this.area = const Value.absent(),
    this.photoUrl = const Value.absent(),
    this.registrationKey = const Value.absent(),
    this.searchText = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  SaversCompanion.insert({
    required String id,
    required String status,
    required String fullName,
    this.phone = const Value.absent(),
    this.customerNumber = const Value.absent(),
    this.qrCode = const Value.absent(),
    this.nfcCardUid = const Value.absent(),
    this.area = const Value.absent(),
    this.photoUrl = const Value.absent(),
    this.registrationKey = const Value.absent(),
    required String searchText,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       status = Value(status),
       fullName = Value(fullName),
       searchText = Value(searchText);
  static Insertable<LocalSaver> custom({
    Expression<String>? id,
    Expression<String>? status,
    Expression<String>? fullName,
    Expression<String>? phone,
    Expression<String>? customerNumber,
    Expression<String>? qrCode,
    Expression<String>? nfcCardUid,
    Expression<String>? area,
    Expression<String>? photoUrl,
    Expression<String>? registrationKey,
    Expression<String>? searchText,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (status != null) 'status': status,
      if (fullName != null) 'full_name': fullName,
      if (phone != null) 'phone': phone,
      if (customerNumber != null) 'customer_number': customerNumber,
      if (qrCode != null) 'qr_code': qrCode,
      if (nfcCardUid != null) 'nfc_card_uid': nfcCardUid,
      if (area != null) 'area': area,
      if (photoUrl != null) 'photo_url': photoUrl,
      if (registrationKey != null) 'registration_key': registrationKey,
      if (searchText != null) 'search_text': searchText,
      if (rowid != null) 'rowid': rowid,
    });
  }

  SaversCompanion copyWith({
    Value<String>? id,
    Value<String>? status,
    Value<String>? fullName,
    Value<String?>? phone,
    Value<String?>? customerNumber,
    Value<String?>? qrCode,
    Value<String?>? nfcCardUid,
    Value<String?>? area,
    Value<String?>? photoUrl,
    Value<String?>? registrationKey,
    Value<String>? searchText,
    Value<int>? rowid,
  }) {
    return SaversCompanion(
      id: id ?? this.id,
      status: status ?? this.status,
      fullName: fullName ?? this.fullName,
      phone: phone ?? this.phone,
      customerNumber: customerNumber ?? this.customerNumber,
      qrCode: qrCode ?? this.qrCode,
      nfcCardUid: nfcCardUid ?? this.nfcCardUid,
      area: area ?? this.area,
      photoUrl: photoUrl ?? this.photoUrl,
      registrationKey: registrationKey ?? this.registrationKey,
      searchText: searchText ?? this.searchText,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(status.value);
    }
    if (fullName.present) {
      map['full_name'] = Variable<String>(fullName.value);
    }
    if (phone.present) {
      map['phone'] = Variable<String>(phone.value);
    }
    if (customerNumber.present) {
      map['customer_number'] = Variable<String>(customerNumber.value);
    }
    if (qrCode.present) {
      map['qr_code'] = Variable<String>(qrCode.value);
    }
    if (nfcCardUid.present) {
      map['nfc_card_uid'] = Variable<String>(nfcCardUid.value);
    }
    if (area.present) {
      map['area'] = Variable<String>(area.value);
    }
    if (photoUrl.present) {
      map['photo_url'] = Variable<String>(photoUrl.value);
    }
    if (registrationKey.present) {
      map['registration_key'] = Variable<String>(registrationKey.value);
    }
    if (searchText.present) {
      map['search_text'] = Variable<String>(searchText.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('SaversCompanion(')
          ..write('id: $id, ')
          ..write('status: $status, ')
          ..write('fullName: $fullName, ')
          ..write('phone: $phone, ')
          ..write('customerNumber: $customerNumber, ')
          ..write('qrCode: $qrCode, ')
          ..write('nfcCardUid: $nfcCardUid, ')
          ..write('area: $area, ')
          ..write('photoUrl: $photoUrl, ')
          ..write('registrationKey: $registrationKey, ')
          ..write('searchText: $searchText, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $SaverAccountsTable extends SaverAccounts
    with TableInfo<$SaverAccountsTable, LocalAccount> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $SaverAccountsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _saverIdMeta = const VerificationMeta(
    'saverId',
  );
  @override
  late final GeneratedColumn<String> saverId = GeneratedColumn<String>(
    'saver_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _accountNumberMeta = const VerificationMeta(
    'accountNumber',
  );
  @override
  late final GeneratedColumn<String> accountNumber = GeneratedColumn<String>(
    'account_number',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _currencyMeta = const VerificationMeta(
    'currency',
  );
  @override
  late final GeneratedColumn<String> currency = GeneratedColumn<String>(
    'currency',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _statusMeta = const VerificationMeta('status');
  @override
  late final GeneratedColumn<String> status = GeneratedColumn<String>(
    'status',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    saverId,
    accountNumber,
    currency,
    status,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'saver_accounts';
  @override
  VerificationContext validateIntegrity(
    Insertable<LocalAccount> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('saver_id')) {
      context.handle(
        _saverIdMeta,
        saverId.isAcceptableOrUnknown(data['saver_id']!, _saverIdMeta),
      );
    } else if (isInserting) {
      context.missing(_saverIdMeta);
    }
    if (data.containsKey('account_number')) {
      context.handle(
        _accountNumberMeta,
        accountNumber.isAcceptableOrUnknown(
          data['account_number']!,
          _accountNumberMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_accountNumberMeta);
    }
    if (data.containsKey('currency')) {
      context.handle(
        _currencyMeta,
        currency.isAcceptableOrUnknown(data['currency']!, _currencyMeta),
      );
    } else if (isInserting) {
      context.missing(_currencyMeta);
    }
    if (data.containsKey('status')) {
      context.handle(
        _statusMeta,
        status.isAcceptableOrUnknown(data['status']!, _statusMeta),
      );
    } else if (isInserting) {
      context.missing(_statusMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  LocalAccount map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LocalAccount(
      id: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}id'],
      )!,
      saverId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}saver_id'],
      )!,
      accountNumber: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}account_number'],
      )!,
      currency: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}currency'],
      )!,
      status: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}status'],
      )!,
    );
  }

  @override
  $SaverAccountsTable createAlias(String alias) {
    return $SaverAccountsTable(attachedDatabase, alias);
  }
}

class LocalAccount extends DataClass implements Insertable<LocalAccount> {
  final String id;
  final String saverId;
  final String accountNumber;
  final String currency;
  final String status;
  const LocalAccount({
    required this.id,
    required this.saverId,
    required this.accountNumber,
    required this.currency,
    required this.status,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['saver_id'] = Variable<String>(saverId);
    map['account_number'] = Variable<String>(accountNumber);
    map['currency'] = Variable<String>(currency);
    map['status'] = Variable<String>(status);
    return map;
  }

  SaverAccountsCompanion toCompanion(bool nullToAbsent) {
    return SaverAccountsCompanion(
      id: Value(id),
      saverId: Value(saverId),
      accountNumber: Value(accountNumber),
      currency: Value(currency),
      status: Value(status),
    );
  }

  factory LocalAccount.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LocalAccount(
      id: serializer.fromJson<String>(json['id']),
      saverId: serializer.fromJson<String>(json['saverId']),
      accountNumber: serializer.fromJson<String>(json['accountNumber']),
      currency: serializer.fromJson<String>(json['currency']),
      status: serializer.fromJson<String>(json['status']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'saverId': serializer.toJson<String>(saverId),
      'accountNumber': serializer.toJson<String>(accountNumber),
      'currency': serializer.toJson<String>(currency),
      'status': serializer.toJson<String>(status),
    };
  }

  LocalAccount copyWith({
    String? id,
    String? saverId,
    String? accountNumber,
    String? currency,
    String? status,
  }) => LocalAccount(
    id: id ?? this.id,
    saverId: saverId ?? this.saverId,
    accountNumber: accountNumber ?? this.accountNumber,
    currency: currency ?? this.currency,
    status: status ?? this.status,
  );
  LocalAccount copyWithCompanion(SaverAccountsCompanion data) {
    return LocalAccount(
      id: data.id.present ? data.id.value : this.id,
      saverId: data.saverId.present ? data.saverId.value : this.saverId,
      accountNumber: data.accountNumber.present
          ? data.accountNumber.value
          : this.accountNumber,
      currency: data.currency.present ? data.currency.value : this.currency,
      status: data.status.present ? data.status.value : this.status,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LocalAccount(')
          ..write('id: $id, ')
          ..write('saverId: $saverId, ')
          ..write('accountNumber: $accountNumber, ')
          ..write('currency: $currency, ')
          ..write('status: $status')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(id, saverId, accountNumber, currency, status);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LocalAccount &&
          other.id == this.id &&
          other.saverId == this.saverId &&
          other.accountNumber == this.accountNumber &&
          other.currency == this.currency &&
          other.status == this.status);
}

class SaverAccountsCompanion extends UpdateCompanion<LocalAccount> {
  final Value<String> id;
  final Value<String> saverId;
  final Value<String> accountNumber;
  final Value<String> currency;
  final Value<String> status;
  final Value<int> rowid;
  const SaverAccountsCompanion({
    this.id = const Value.absent(),
    this.saverId = const Value.absent(),
    this.accountNumber = const Value.absent(),
    this.currency = const Value.absent(),
    this.status = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  SaverAccountsCompanion.insert({
    required String id,
    required String saverId,
    required String accountNumber,
    required String currency,
    required String status,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       saverId = Value(saverId),
       accountNumber = Value(accountNumber),
       currency = Value(currency),
       status = Value(status);
  static Insertable<LocalAccount> custom({
    Expression<String>? id,
    Expression<String>? saverId,
    Expression<String>? accountNumber,
    Expression<String>? currency,
    Expression<String>? status,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (saverId != null) 'saver_id': saverId,
      if (accountNumber != null) 'account_number': accountNumber,
      if (currency != null) 'currency': currency,
      if (status != null) 'status': status,
      if (rowid != null) 'rowid': rowid,
    });
  }

  SaverAccountsCompanion copyWith({
    Value<String>? id,
    Value<String>? saverId,
    Value<String>? accountNumber,
    Value<String>? currency,
    Value<String>? status,
    Value<int>? rowid,
  }) {
    return SaverAccountsCompanion(
      id: id ?? this.id,
      saverId: saverId ?? this.saverId,
      accountNumber: accountNumber ?? this.accountNumber,
      currency: currency ?? this.currency,
      status: status ?? this.status,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (saverId.present) {
      map['saver_id'] = Variable<String>(saverId.value);
    }
    if (accountNumber.present) {
      map['account_number'] = Variable<String>(accountNumber.value);
    }
    if (currency.present) {
      map['currency'] = Variable<String>(currency.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(status.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('SaverAccountsCompanion(')
          ..write('id: $id, ')
          ..write('saverId: $saverId, ')
          ..write('accountNumber: $accountNumber, ')
          ..write('currency: $currency, ')
          ..write('status: $status, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $CurrenciesTable extends Currencies
    with TableInfo<$CurrenciesTable, LocalCurrency> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $CurrenciesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _codeMeta = const VerificationMeta('code');
  @override
  late final GeneratedColumn<String> code = GeneratedColumn<String>(
    'code',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _nameMeta = const VerificationMeta('name');
  @override
  late final GeneratedColumn<String> name = GeneratedColumn<String>(
    'name',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _decimalPlacesMeta = const VerificationMeta(
    'decimalPlaces',
  );
  @override
  late final GeneratedColumn<int> decimalPlaces = GeneratedColumn<int>(
    'decimal_places',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [code, name, decimalPlaces];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'currencies';
  @override
  VerificationContext validateIntegrity(
    Insertable<LocalCurrency> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('code')) {
      context.handle(
        _codeMeta,
        code.isAcceptableOrUnknown(data['code']!, _codeMeta),
      );
    } else if (isInserting) {
      context.missing(_codeMeta);
    }
    if (data.containsKey('name')) {
      context.handle(
        _nameMeta,
        name.isAcceptableOrUnknown(data['name']!, _nameMeta),
      );
    } else if (isInserting) {
      context.missing(_nameMeta);
    }
    if (data.containsKey('decimal_places')) {
      context.handle(
        _decimalPlacesMeta,
        decimalPlaces.isAcceptableOrUnknown(
          data['decimal_places']!,
          _decimalPlacesMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_decimalPlacesMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {code};
  @override
  LocalCurrency map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LocalCurrency(
      code: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}code'],
      )!,
      name: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}name'],
      )!,
      decimalPlaces: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}decimal_places'],
      )!,
    );
  }

  @override
  $CurrenciesTable createAlias(String alias) {
    return $CurrenciesTable(attachedDatabase, alias);
  }
}

class LocalCurrency extends DataClass implements Insertable<LocalCurrency> {
  final String code;
  final String name;
  final int decimalPlaces;
  const LocalCurrency({
    required this.code,
    required this.name,
    required this.decimalPlaces,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['code'] = Variable<String>(code);
    map['name'] = Variable<String>(name);
    map['decimal_places'] = Variable<int>(decimalPlaces);
    return map;
  }

  CurrenciesCompanion toCompanion(bool nullToAbsent) {
    return CurrenciesCompanion(
      code: Value(code),
      name: Value(name),
      decimalPlaces: Value(decimalPlaces),
    );
  }

  factory LocalCurrency.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LocalCurrency(
      code: serializer.fromJson<String>(json['code']),
      name: serializer.fromJson<String>(json['name']),
      decimalPlaces: serializer.fromJson<int>(json['decimalPlaces']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'code': serializer.toJson<String>(code),
      'name': serializer.toJson<String>(name),
      'decimalPlaces': serializer.toJson<int>(decimalPlaces),
    };
  }

  LocalCurrency copyWith({String? code, String? name, int? decimalPlaces}) =>
      LocalCurrency(
        code: code ?? this.code,
        name: name ?? this.name,
        decimalPlaces: decimalPlaces ?? this.decimalPlaces,
      );
  LocalCurrency copyWithCompanion(CurrenciesCompanion data) {
    return LocalCurrency(
      code: data.code.present ? data.code.value : this.code,
      name: data.name.present ? data.name.value : this.name,
      decimalPlaces: data.decimalPlaces.present
          ? data.decimalPlaces.value
          : this.decimalPlaces,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LocalCurrency(')
          ..write('code: $code, ')
          ..write('name: $name, ')
          ..write('decimalPlaces: $decimalPlaces')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(code, name, decimalPlaces);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LocalCurrency &&
          other.code == this.code &&
          other.name == this.name &&
          other.decimalPlaces == this.decimalPlaces);
}

class CurrenciesCompanion extends UpdateCompanion<LocalCurrency> {
  final Value<String> code;
  final Value<String> name;
  final Value<int> decimalPlaces;
  final Value<int> rowid;
  const CurrenciesCompanion({
    this.code = const Value.absent(),
    this.name = const Value.absent(),
    this.decimalPlaces = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  CurrenciesCompanion.insert({
    required String code,
    required String name,
    required int decimalPlaces,
    this.rowid = const Value.absent(),
  }) : code = Value(code),
       name = Value(name),
       decimalPlaces = Value(decimalPlaces);
  static Insertable<LocalCurrency> custom({
    Expression<String>? code,
    Expression<String>? name,
    Expression<int>? decimalPlaces,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (code != null) 'code': code,
      if (name != null) 'name': name,
      if (decimalPlaces != null) 'decimal_places': decimalPlaces,
      if (rowid != null) 'rowid': rowid,
    });
  }

  CurrenciesCompanion copyWith({
    Value<String>? code,
    Value<String>? name,
    Value<int>? decimalPlaces,
    Value<int>? rowid,
  }) {
    return CurrenciesCompanion(
      code: code ?? this.code,
      name: name ?? this.name,
      decimalPlaces: decimalPlaces ?? this.decimalPlaces,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (code.present) {
      map['code'] = Variable<String>(code.value);
    }
    if (name.present) {
      map['name'] = Variable<String>(name.value);
    }
    if (decimalPlaces.present) {
      map['decimal_places'] = Variable<int>(decimalPlaces.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('CurrenciesCompanion(')
          ..write('code: $code, ')
          ..write('name: $name, ')
          ..write('decimalPlaces: $decimalPlaces, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $CollectionsTable extends Collections
    with TableInfo<$CollectionsTable, LocalCollection> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $CollectionsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _keyMeta = const VerificationMeta('key');
  @override
  late final GeneratedColumn<String> key = GeneratedColumn<String>(
    'key',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _stateMeta = const VerificationMeta('state');
  @override
  late final GeneratedColumn<String> state = GeneratedColumn<String>(
    'state',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _saverIdMeta = const VerificationMeta(
    'saverId',
  );
  @override
  late final GeneratedColumn<String> saverId = GeneratedColumn<String>(
    'saver_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _saverNameMeta = const VerificationMeta(
    'saverName',
  );
  @override
  late final GeneratedColumn<String> saverName = GeneratedColumn<String>(
    'saver_name',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _customerNumberMeta = const VerificationMeta(
    'customerNumber',
  );
  @override
  late final GeneratedColumn<String> customerNumber = GeneratedColumn<String>(
    'customer_number',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _accountIdMeta = const VerificationMeta(
    'accountId',
  );
  @override
  late final GeneratedColumn<String> accountId = GeneratedColumn<String>(
    'account_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _accountNumberMeta = const VerificationMeta(
    'accountNumber',
  );
  @override
  late final GeneratedColumn<String> accountNumber = GeneratedColumn<String>(
    'account_number',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _currencyMeta = const VerificationMeta(
    'currency',
  );
  @override
  late final GeneratedColumn<String> currency = GeneratedColumn<String>(
    'currency',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _amountMeta = const VerificationMeta('amount');
  @override
  late final GeneratedColumn<String> amount = GeneratedColumn<String>(
    'amount',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _collectedAtMeta = const VerificationMeta(
    'collectedAt',
  );
  @override
  late final GeneratedColumn<DateTime> collectedAt = GeneratedColumn<DateTime>(
    'collected_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _latitudeMeta = const VerificationMeta(
    'latitude',
  );
  @override
  late final GeneratedColumn<double> latitude = GeneratedColumn<double>(
    'latitude',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _longitudeMeta = const VerificationMeta(
    'longitude',
  );
  @override
  late final GeneratedColumn<double> longitude = GeneratedColumn<double>(
    'longitude',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _receiptMeta = const VerificationMeta(
    'receipt',
  );
  @override
  late final GeneratedColumn<String> receipt = GeneratedColumn<String>(
    'receipt',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _errorMeta = const VerificationMeta('error');
  @override
  late final GeneratedColumn<String> error = GeneratedColumn<String>(
    'error',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    key,
    state,
    saverId,
    saverName,
    customerNumber,
    accountId,
    accountNumber,
    currency,
    amount,
    collectedAt,
    latitude,
    longitude,
    receipt,
    error,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'collections';
  @override
  VerificationContext validateIntegrity(
    Insertable<LocalCollection> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('key')) {
      context.handle(
        _keyMeta,
        key.isAcceptableOrUnknown(data['key']!, _keyMeta),
      );
    } else if (isInserting) {
      context.missing(_keyMeta);
    }
    if (data.containsKey('state')) {
      context.handle(
        _stateMeta,
        state.isAcceptableOrUnknown(data['state']!, _stateMeta),
      );
    } else if (isInserting) {
      context.missing(_stateMeta);
    }
    if (data.containsKey('saver_id')) {
      context.handle(
        _saverIdMeta,
        saverId.isAcceptableOrUnknown(data['saver_id']!, _saverIdMeta),
      );
    } else if (isInserting) {
      context.missing(_saverIdMeta);
    }
    if (data.containsKey('saver_name')) {
      context.handle(
        _saverNameMeta,
        saverName.isAcceptableOrUnknown(data['saver_name']!, _saverNameMeta),
      );
    } else if (isInserting) {
      context.missing(_saverNameMeta);
    }
    if (data.containsKey('customer_number')) {
      context.handle(
        _customerNumberMeta,
        customerNumber.isAcceptableOrUnknown(
          data['customer_number']!,
          _customerNumberMeta,
        ),
      );
    }
    if (data.containsKey('account_id')) {
      context.handle(
        _accountIdMeta,
        accountId.isAcceptableOrUnknown(data['account_id']!, _accountIdMeta),
      );
    } else if (isInserting) {
      context.missing(_accountIdMeta);
    }
    if (data.containsKey('account_number')) {
      context.handle(
        _accountNumberMeta,
        accountNumber.isAcceptableOrUnknown(
          data['account_number']!,
          _accountNumberMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_accountNumberMeta);
    }
    if (data.containsKey('currency')) {
      context.handle(
        _currencyMeta,
        currency.isAcceptableOrUnknown(data['currency']!, _currencyMeta),
      );
    } else if (isInserting) {
      context.missing(_currencyMeta);
    }
    if (data.containsKey('amount')) {
      context.handle(
        _amountMeta,
        amount.isAcceptableOrUnknown(data['amount']!, _amountMeta),
      );
    } else if (isInserting) {
      context.missing(_amountMeta);
    }
    if (data.containsKey('collected_at')) {
      context.handle(
        _collectedAtMeta,
        collectedAt.isAcceptableOrUnknown(
          data['collected_at']!,
          _collectedAtMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_collectedAtMeta);
    }
    if (data.containsKey('latitude')) {
      context.handle(
        _latitudeMeta,
        latitude.isAcceptableOrUnknown(data['latitude']!, _latitudeMeta),
      );
    }
    if (data.containsKey('longitude')) {
      context.handle(
        _longitudeMeta,
        longitude.isAcceptableOrUnknown(data['longitude']!, _longitudeMeta),
      );
    }
    if (data.containsKey('receipt')) {
      context.handle(
        _receiptMeta,
        receipt.isAcceptableOrUnknown(data['receipt']!, _receiptMeta),
      );
    }
    if (data.containsKey('error')) {
      context.handle(
        _errorMeta,
        error.isAcceptableOrUnknown(data['error']!, _errorMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {key};
  @override
  LocalCollection map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return LocalCollection(
      key: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}key'],
      )!,
      state: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}state'],
      )!,
      saverId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}saver_id'],
      )!,
      saverName: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}saver_name'],
      )!,
      customerNumber: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}customer_number'],
      ),
      accountId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}account_id'],
      )!,
      accountNumber: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}account_number'],
      )!,
      currency: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}currency'],
      )!,
      amount: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}amount'],
      )!,
      collectedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}collected_at'],
      )!,
      latitude: attachedDatabase.typeMapping.read(
        DriftSqlType.double,
        data['${effectivePrefix}latitude'],
      ),
      longitude: attachedDatabase.typeMapping.read(
        DriftSqlType.double,
        data['${effectivePrefix}longitude'],
      ),
      receipt: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}receipt'],
      ),
      error: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}error'],
      ),
    );
  }

  @override
  $CollectionsTable createAlias(String alias) {
    return $CollectionsTable(attachedDatabase, alias);
  }
}

class LocalCollection extends DataClass implements Insertable<LocalCollection> {
  /// The idempotency key sent to the API.
  final String key;
  final String state;
  final String saverId;
  final String saverName;
  final String? customerNumber;
  final String accountId;
  final String accountNumber;
  final String currency;

  /// Plain, as the API takes it: "50000".
  final String amount;
  final DateTime collectedAt;
  final double? latitude;
  final double? longitude;

  /// The API's receipt, as JSON.
  final String? receipt;
  final String? error;
  const LocalCollection({
    required this.key,
    required this.state,
    required this.saverId,
    required this.saverName,
    this.customerNumber,
    required this.accountId,
    required this.accountNumber,
    required this.currency,
    required this.amount,
    required this.collectedAt,
    this.latitude,
    this.longitude,
    this.receipt,
    this.error,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['key'] = Variable<String>(key);
    map['state'] = Variable<String>(state);
    map['saver_id'] = Variable<String>(saverId);
    map['saver_name'] = Variable<String>(saverName);
    if (!nullToAbsent || customerNumber != null) {
      map['customer_number'] = Variable<String>(customerNumber);
    }
    map['account_id'] = Variable<String>(accountId);
    map['account_number'] = Variable<String>(accountNumber);
    map['currency'] = Variable<String>(currency);
    map['amount'] = Variable<String>(amount);
    map['collected_at'] = Variable<DateTime>(collectedAt);
    if (!nullToAbsent || latitude != null) {
      map['latitude'] = Variable<double>(latitude);
    }
    if (!nullToAbsent || longitude != null) {
      map['longitude'] = Variable<double>(longitude);
    }
    if (!nullToAbsent || receipt != null) {
      map['receipt'] = Variable<String>(receipt);
    }
    if (!nullToAbsent || error != null) {
      map['error'] = Variable<String>(error);
    }
    return map;
  }

  CollectionsCompanion toCompanion(bool nullToAbsent) {
    return CollectionsCompanion(
      key: Value(key),
      state: Value(state),
      saverId: Value(saverId),
      saverName: Value(saverName),
      customerNumber: customerNumber == null && nullToAbsent
          ? const Value.absent()
          : Value(customerNumber),
      accountId: Value(accountId),
      accountNumber: Value(accountNumber),
      currency: Value(currency),
      amount: Value(amount),
      collectedAt: Value(collectedAt),
      latitude: latitude == null && nullToAbsent
          ? const Value.absent()
          : Value(latitude),
      longitude: longitude == null && nullToAbsent
          ? const Value.absent()
          : Value(longitude),
      receipt: receipt == null && nullToAbsent
          ? const Value.absent()
          : Value(receipt),
      error: error == null && nullToAbsent
          ? const Value.absent()
          : Value(error),
    );
  }

  factory LocalCollection.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return LocalCollection(
      key: serializer.fromJson<String>(json['key']),
      state: serializer.fromJson<String>(json['state']),
      saverId: serializer.fromJson<String>(json['saverId']),
      saverName: serializer.fromJson<String>(json['saverName']),
      customerNumber: serializer.fromJson<String?>(json['customerNumber']),
      accountId: serializer.fromJson<String>(json['accountId']),
      accountNumber: serializer.fromJson<String>(json['accountNumber']),
      currency: serializer.fromJson<String>(json['currency']),
      amount: serializer.fromJson<String>(json['amount']),
      collectedAt: serializer.fromJson<DateTime>(json['collectedAt']),
      latitude: serializer.fromJson<double?>(json['latitude']),
      longitude: serializer.fromJson<double?>(json['longitude']),
      receipt: serializer.fromJson<String?>(json['receipt']),
      error: serializer.fromJson<String?>(json['error']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'key': serializer.toJson<String>(key),
      'state': serializer.toJson<String>(state),
      'saverId': serializer.toJson<String>(saverId),
      'saverName': serializer.toJson<String>(saverName),
      'customerNumber': serializer.toJson<String?>(customerNumber),
      'accountId': serializer.toJson<String>(accountId),
      'accountNumber': serializer.toJson<String>(accountNumber),
      'currency': serializer.toJson<String>(currency),
      'amount': serializer.toJson<String>(amount),
      'collectedAt': serializer.toJson<DateTime>(collectedAt),
      'latitude': serializer.toJson<double?>(latitude),
      'longitude': serializer.toJson<double?>(longitude),
      'receipt': serializer.toJson<String?>(receipt),
      'error': serializer.toJson<String?>(error),
    };
  }

  LocalCollection copyWith({
    String? key,
    String? state,
    String? saverId,
    String? saverName,
    Value<String?> customerNumber = const Value.absent(),
    String? accountId,
    String? accountNumber,
    String? currency,
    String? amount,
    DateTime? collectedAt,
    Value<double?> latitude = const Value.absent(),
    Value<double?> longitude = const Value.absent(),
    Value<String?> receipt = const Value.absent(),
    Value<String?> error = const Value.absent(),
  }) => LocalCollection(
    key: key ?? this.key,
    state: state ?? this.state,
    saverId: saverId ?? this.saverId,
    saverName: saverName ?? this.saverName,
    customerNumber: customerNumber.present
        ? customerNumber.value
        : this.customerNumber,
    accountId: accountId ?? this.accountId,
    accountNumber: accountNumber ?? this.accountNumber,
    currency: currency ?? this.currency,
    amount: amount ?? this.amount,
    collectedAt: collectedAt ?? this.collectedAt,
    latitude: latitude.present ? latitude.value : this.latitude,
    longitude: longitude.present ? longitude.value : this.longitude,
    receipt: receipt.present ? receipt.value : this.receipt,
    error: error.present ? error.value : this.error,
  );
  LocalCollection copyWithCompanion(CollectionsCompanion data) {
    return LocalCollection(
      key: data.key.present ? data.key.value : this.key,
      state: data.state.present ? data.state.value : this.state,
      saverId: data.saverId.present ? data.saverId.value : this.saverId,
      saverName: data.saverName.present ? data.saverName.value : this.saverName,
      customerNumber: data.customerNumber.present
          ? data.customerNumber.value
          : this.customerNumber,
      accountId: data.accountId.present ? data.accountId.value : this.accountId,
      accountNumber: data.accountNumber.present
          ? data.accountNumber.value
          : this.accountNumber,
      currency: data.currency.present ? data.currency.value : this.currency,
      amount: data.amount.present ? data.amount.value : this.amount,
      collectedAt: data.collectedAt.present
          ? data.collectedAt.value
          : this.collectedAt,
      latitude: data.latitude.present ? data.latitude.value : this.latitude,
      longitude: data.longitude.present ? data.longitude.value : this.longitude,
      receipt: data.receipt.present ? data.receipt.value : this.receipt,
      error: data.error.present ? data.error.value : this.error,
    );
  }

  @override
  String toString() {
    return (StringBuffer('LocalCollection(')
          ..write('key: $key, ')
          ..write('state: $state, ')
          ..write('saverId: $saverId, ')
          ..write('saverName: $saverName, ')
          ..write('customerNumber: $customerNumber, ')
          ..write('accountId: $accountId, ')
          ..write('accountNumber: $accountNumber, ')
          ..write('currency: $currency, ')
          ..write('amount: $amount, ')
          ..write('collectedAt: $collectedAt, ')
          ..write('latitude: $latitude, ')
          ..write('longitude: $longitude, ')
          ..write('receipt: $receipt, ')
          ..write('error: $error')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    key,
    state,
    saverId,
    saverName,
    customerNumber,
    accountId,
    accountNumber,
    currency,
    amount,
    collectedAt,
    latitude,
    longitude,
    receipt,
    error,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is LocalCollection &&
          other.key == this.key &&
          other.state == this.state &&
          other.saverId == this.saverId &&
          other.saverName == this.saverName &&
          other.customerNumber == this.customerNumber &&
          other.accountId == this.accountId &&
          other.accountNumber == this.accountNumber &&
          other.currency == this.currency &&
          other.amount == this.amount &&
          other.collectedAt == this.collectedAt &&
          other.latitude == this.latitude &&
          other.longitude == this.longitude &&
          other.receipt == this.receipt &&
          other.error == this.error);
}

class CollectionsCompanion extends UpdateCompanion<LocalCollection> {
  final Value<String> key;
  final Value<String> state;
  final Value<String> saverId;
  final Value<String> saverName;
  final Value<String?> customerNumber;
  final Value<String> accountId;
  final Value<String> accountNumber;
  final Value<String> currency;
  final Value<String> amount;
  final Value<DateTime> collectedAt;
  final Value<double?> latitude;
  final Value<double?> longitude;
  final Value<String?> receipt;
  final Value<String?> error;
  final Value<int> rowid;
  const CollectionsCompanion({
    this.key = const Value.absent(),
    this.state = const Value.absent(),
    this.saverId = const Value.absent(),
    this.saverName = const Value.absent(),
    this.customerNumber = const Value.absent(),
    this.accountId = const Value.absent(),
    this.accountNumber = const Value.absent(),
    this.currency = const Value.absent(),
    this.amount = const Value.absent(),
    this.collectedAt = const Value.absent(),
    this.latitude = const Value.absent(),
    this.longitude = const Value.absent(),
    this.receipt = const Value.absent(),
    this.error = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  CollectionsCompanion.insert({
    required String key,
    required String state,
    required String saverId,
    required String saverName,
    this.customerNumber = const Value.absent(),
    required String accountId,
    required String accountNumber,
    required String currency,
    required String amount,
    required DateTime collectedAt,
    this.latitude = const Value.absent(),
    this.longitude = const Value.absent(),
    this.receipt = const Value.absent(),
    this.error = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : key = Value(key),
       state = Value(state),
       saverId = Value(saverId),
       saverName = Value(saverName),
       accountId = Value(accountId),
       accountNumber = Value(accountNumber),
       currency = Value(currency),
       amount = Value(amount),
       collectedAt = Value(collectedAt);
  static Insertable<LocalCollection> custom({
    Expression<String>? key,
    Expression<String>? state,
    Expression<String>? saverId,
    Expression<String>? saverName,
    Expression<String>? customerNumber,
    Expression<String>? accountId,
    Expression<String>? accountNumber,
    Expression<String>? currency,
    Expression<String>? amount,
    Expression<DateTime>? collectedAt,
    Expression<double>? latitude,
    Expression<double>? longitude,
    Expression<String>? receipt,
    Expression<String>? error,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (key != null) 'key': key,
      if (state != null) 'state': state,
      if (saverId != null) 'saver_id': saverId,
      if (saverName != null) 'saver_name': saverName,
      if (customerNumber != null) 'customer_number': customerNumber,
      if (accountId != null) 'account_id': accountId,
      if (accountNumber != null) 'account_number': accountNumber,
      if (currency != null) 'currency': currency,
      if (amount != null) 'amount': amount,
      if (collectedAt != null) 'collected_at': collectedAt,
      if (latitude != null) 'latitude': latitude,
      if (longitude != null) 'longitude': longitude,
      if (receipt != null) 'receipt': receipt,
      if (error != null) 'error': error,
      if (rowid != null) 'rowid': rowid,
    });
  }

  CollectionsCompanion copyWith({
    Value<String>? key,
    Value<String>? state,
    Value<String>? saverId,
    Value<String>? saverName,
    Value<String?>? customerNumber,
    Value<String>? accountId,
    Value<String>? accountNumber,
    Value<String>? currency,
    Value<String>? amount,
    Value<DateTime>? collectedAt,
    Value<double?>? latitude,
    Value<double?>? longitude,
    Value<String?>? receipt,
    Value<String?>? error,
    Value<int>? rowid,
  }) {
    return CollectionsCompanion(
      key: key ?? this.key,
      state: state ?? this.state,
      saverId: saverId ?? this.saverId,
      saverName: saverName ?? this.saverName,
      customerNumber: customerNumber ?? this.customerNumber,
      accountId: accountId ?? this.accountId,
      accountNumber: accountNumber ?? this.accountNumber,
      currency: currency ?? this.currency,
      amount: amount ?? this.amount,
      collectedAt: collectedAt ?? this.collectedAt,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      receipt: receipt ?? this.receipt,
      error: error ?? this.error,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (key.present) {
      map['key'] = Variable<String>(key.value);
    }
    if (state.present) {
      map['state'] = Variable<String>(state.value);
    }
    if (saverId.present) {
      map['saver_id'] = Variable<String>(saverId.value);
    }
    if (saverName.present) {
      map['saver_name'] = Variable<String>(saverName.value);
    }
    if (customerNumber.present) {
      map['customer_number'] = Variable<String>(customerNumber.value);
    }
    if (accountId.present) {
      map['account_id'] = Variable<String>(accountId.value);
    }
    if (accountNumber.present) {
      map['account_number'] = Variable<String>(accountNumber.value);
    }
    if (currency.present) {
      map['currency'] = Variable<String>(currency.value);
    }
    if (amount.present) {
      map['amount'] = Variable<String>(amount.value);
    }
    if (collectedAt.present) {
      map['collected_at'] = Variable<DateTime>(collectedAt.value);
    }
    if (latitude.present) {
      map['latitude'] = Variable<double>(latitude.value);
    }
    if (longitude.present) {
      map['longitude'] = Variable<double>(longitude.value);
    }
    if (receipt.present) {
      map['receipt'] = Variable<String>(receipt.value);
    }
    if (error.present) {
      map['error'] = Variable<String>(error.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('CollectionsCompanion(')
          ..write('key: $key, ')
          ..write('state: $state, ')
          ..write('saverId: $saverId, ')
          ..write('saverName: $saverName, ')
          ..write('customerNumber: $customerNumber, ')
          ..write('accountId: $accountId, ')
          ..write('accountNumber: $accountNumber, ')
          ..write('currency: $currency, ')
          ..write('amount: $amount, ')
          ..write('collectedAt: $collectedAt, ')
          ..write('latitude: $latitude, ')
          ..write('longitude: $longitude, ')
          ..write('receipt: $receipt, ')
          ..write('error: $error, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $KeyValuesTable extends KeyValues
    with TableInfo<$KeyValuesTable, KeyValue> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $KeyValuesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _keyMeta = const VerificationMeta('key');
  @override
  late final GeneratedColumn<String> key = GeneratedColumn<String>(
    'key',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _valueMeta = const VerificationMeta('value');
  @override
  late final GeneratedColumn<String> value = GeneratedColumn<String>(
    'value',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [key, value];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'key_values';
  @override
  VerificationContext validateIntegrity(
    Insertable<KeyValue> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('key')) {
      context.handle(
        _keyMeta,
        key.isAcceptableOrUnknown(data['key']!, _keyMeta),
      );
    } else if (isInserting) {
      context.missing(_keyMeta);
    }
    if (data.containsKey('value')) {
      context.handle(
        _valueMeta,
        value.isAcceptableOrUnknown(data['value']!, _valueMeta),
      );
    } else if (isInserting) {
      context.missing(_valueMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {key};
  @override
  KeyValue map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return KeyValue(
      key: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}key'],
      )!,
      value: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}value'],
      )!,
    );
  }

  @override
  $KeyValuesTable createAlias(String alias) {
    return $KeyValuesTable(attachedDatabase, alias);
  }
}

class KeyValue extends DataClass implements Insertable<KeyValue> {
  final String key;
  final String value;
  const KeyValue({required this.key, required this.value});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['key'] = Variable<String>(key);
    map['value'] = Variable<String>(value);
    return map;
  }

  KeyValuesCompanion toCompanion(bool nullToAbsent) {
    return KeyValuesCompanion(key: Value(key), value: Value(value));
  }

  factory KeyValue.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return KeyValue(
      key: serializer.fromJson<String>(json['key']),
      value: serializer.fromJson<String>(json['value']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'key': serializer.toJson<String>(key),
      'value': serializer.toJson<String>(value),
    };
  }

  KeyValue copyWith({String? key, String? value}) =>
      KeyValue(key: key ?? this.key, value: value ?? this.value);
  KeyValue copyWithCompanion(KeyValuesCompanion data) {
    return KeyValue(
      key: data.key.present ? data.key.value : this.key,
      value: data.value.present ? data.value.value : this.value,
    );
  }

  @override
  String toString() {
    return (StringBuffer('KeyValue(')
          ..write('key: $key, ')
          ..write('value: $value')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(key, value);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is KeyValue && other.key == this.key && other.value == this.value);
}

class KeyValuesCompanion extends UpdateCompanion<KeyValue> {
  final Value<String> key;
  final Value<String> value;
  final Value<int> rowid;
  const KeyValuesCompanion({
    this.key = const Value.absent(),
    this.value = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  KeyValuesCompanion.insert({
    required String key,
    required String value,
    this.rowid = const Value.absent(),
  }) : key = Value(key),
       value = Value(value);
  static Insertable<KeyValue> custom({
    Expression<String>? key,
    Expression<String>? value,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (key != null) 'key': key,
      if (value != null) 'value': value,
      if (rowid != null) 'rowid': rowid,
    });
  }

  KeyValuesCompanion copyWith({
    Value<String>? key,
    Value<String>? value,
    Value<int>? rowid,
  }) {
    return KeyValuesCompanion(
      key: key ?? this.key,
      value: value ?? this.value,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (key.present) {
      map['key'] = Variable<String>(key.value);
    }
    if (value.present) {
      map['value'] = Variable<String>(value.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('KeyValuesCompanion(')
          ..write('key: $key, ')
          ..write('value: $value, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

abstract class _$LocalDb extends GeneratedDatabase {
  _$LocalDb(QueryExecutor e) : super(e);
  $LocalDbManager get managers => $LocalDbManager(this);
  late final $SaversTable savers = $SaversTable(this);
  late final $SaverAccountsTable saverAccounts = $SaverAccountsTable(this);
  late final $CurrenciesTable currencies = $CurrenciesTable(this);
  late final $CollectionsTable collections = $CollectionsTable(this);
  late final $KeyValuesTable keyValues = $KeyValuesTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities => [
    savers,
    saverAccounts,
    currencies,
    collections,
    keyValues,
  ];
}

typedef $$SaversTableCreateCompanionBuilder = SaversCompanion Function({
  required String id,
  required String status,
  required String fullName,
  Value<String?> phone,
  Value<String?> customerNumber,
  Value<String?> qrCode,
  Value<String?> nfcCardUid,
  Value<String?> area,
  Value<String?> photoUrl,
  Value<String?> registrationKey,
  required String searchText,
  Value<int> rowid,
});
typedef $$SaversTableUpdateCompanionBuilder = SaversCompanion Function({
  Value<String> id,
  Value<String> status,
  Value<String> fullName,
  Value<String?> phone,
  Value<String?> customerNumber,
  Value<String?> qrCode,
  Value<String?> nfcCardUid,
  Value<String?> area,
  Value<String?> photoUrl,
  Value<String?> registrationKey,
  Value<String> searchText,
  Value<int> rowid,
});

class $$SaversTableFilterComposer extends Composer<_$LocalDb, $SaversTable> {
  $$SaversTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get fullName => $composableBuilder(
    column: $table.fullName,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get phone => $composableBuilder(
    column: $table.phone,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get customerNumber => $composableBuilder(
    column: $table.customerNumber,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get qrCode => $composableBuilder(
    column: $table.qrCode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get nfcCardUid => $composableBuilder(
    column: $table.nfcCardUid,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get area => $composableBuilder(
    column: $table.area,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get photoUrl => $composableBuilder(
    column: $table.photoUrl,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get registrationKey => $composableBuilder(
    column: $table.registrationKey,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get searchText => $composableBuilder(
    column: $table.searchText,
    builder: (column) => ColumnFilters(column),
  );
}

class $$SaversTableOrderingComposer extends Composer<_$LocalDb, $SaversTable> {
  $$SaversTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get fullName => $composableBuilder(
    column: $table.fullName,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get phone => $composableBuilder(
    column: $table.phone,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get customerNumber => $composableBuilder(
    column: $table.customerNumber,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get qrCode => $composableBuilder(
    column: $table.qrCode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get nfcCardUid => $composableBuilder(
    column: $table.nfcCardUid,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get area => $composableBuilder(
    column: $table.area,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get photoUrl => $composableBuilder(
    column: $table.photoUrl,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get registrationKey => $composableBuilder(
    column: $table.registrationKey,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get searchText => $composableBuilder(
    column: $table.searchText,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$SaversTableAnnotationComposer
    extends Composer<_$LocalDb, $SaversTable> {
  $$SaversTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumn<String> get fullName =>
      $composableBuilder(column: $table.fullName, builder: (column) => column);

  GeneratedColumn<String> get phone =>
      $composableBuilder(column: $table.phone, builder: (column) => column);

  GeneratedColumn<String> get customerNumber => $composableBuilder(
    column: $table.customerNumber,
    builder: (column) => column,
  );

  GeneratedColumn<String> get qrCode =>
      $composableBuilder(column: $table.qrCode, builder: (column) => column);

  GeneratedColumn<String> get nfcCardUid => $composableBuilder(
    column: $table.nfcCardUid,
    builder: (column) => column,
  );

  GeneratedColumn<String> get area =>
      $composableBuilder(column: $table.area, builder: (column) => column);

  GeneratedColumn<String> get photoUrl =>
      $composableBuilder(column: $table.photoUrl, builder: (column) => column);

  GeneratedColumn<String> get registrationKey => $composableBuilder(
    column: $table.registrationKey,
    builder: (column) => column,
  );

  GeneratedColumn<String> get searchText => $composableBuilder(
    column: $table.searchText,
    builder: (column) => column,
  );
}

class $$SaversTableTableManager
    extends
        RootTableManager<
          _$LocalDb,
          $SaversTable,
          LocalSaver,
          $$SaversTableFilterComposer,
          $$SaversTableOrderingComposer,
          $$SaversTableAnnotationComposer,
          $$SaversTableCreateCompanionBuilder,
          $$SaversTableUpdateCompanionBuilder,
          (LocalSaver, BaseReferences<_$LocalDb, $SaversTable, LocalSaver>),
          LocalSaver,
          PrefetchHooks Function()
        > {
  $$SaversTableTableManager(_$LocalDb db, $SaversTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$SaversTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$SaversTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$SaversTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> status = const Value.absent(),
                Value<String> fullName = const Value.absent(),
                Value<String?> phone = const Value.absent(),
                Value<String?> customerNumber = const Value.absent(),
                Value<String?> qrCode = const Value.absent(),
                Value<String?> nfcCardUid = const Value.absent(),
                Value<String?> area = const Value.absent(),
                Value<String?> photoUrl = const Value.absent(),
                Value<String?> registrationKey = const Value.absent(),
                Value<String> searchText = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => SaversCompanion(
                id: id,
                status: status,
                fullName: fullName,
                phone: phone,
                customerNumber: customerNumber,
                qrCode: qrCode,
                nfcCardUid: nfcCardUid,
                area: area,
                photoUrl: photoUrl,
                registrationKey: registrationKey,
                searchText: searchText,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String status,
                required String fullName,
                Value<String?> phone = const Value.absent(),
                Value<String?> customerNumber = const Value.absent(),
                Value<String?> qrCode = const Value.absent(),
                Value<String?> nfcCardUid = const Value.absent(),
                Value<String?> area = const Value.absent(),
                Value<String?> photoUrl = const Value.absent(),
                Value<String?> registrationKey = const Value.absent(),
                required String searchText,
                Value<int> rowid = const Value.absent(),
              }) => SaversCompanion.insert(
                id: id,
                status: status,
                fullName: fullName,
                phone: phone,
                customerNumber: customerNumber,
                qrCode: qrCode,
                nfcCardUid: nfcCardUid,
                area: area,
                photoUrl: photoUrl,
                registrationKey: registrationKey,
                searchText: searchText,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$SaversTable, LocalSaver>(table),
                  BaseReferences<_$LocalDb, $SaversTable, LocalSaver>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$SaversTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDb,
      $SaversTable,
      LocalSaver,
      $$SaversTableFilterComposer,
      $$SaversTableOrderingComposer,
      $$SaversTableAnnotationComposer,
      $$SaversTableCreateCompanionBuilder,
      $$SaversTableUpdateCompanionBuilder,
      (LocalSaver, BaseReferences<_$LocalDb, $SaversTable, LocalSaver>),
      LocalSaver,
      PrefetchHooks Function()
    >;
typedef $$SaverAccountsTableCreateCompanionBuilder =
    SaverAccountsCompanion Function({
      required String id,
      required String saverId,
      required String accountNumber,
      required String currency,
      required String status,
      Value<int> rowid,
    });
typedef $$SaverAccountsTableUpdateCompanionBuilder =
    SaverAccountsCompanion Function({
      Value<String> id,
      Value<String> saverId,
      Value<String> accountNumber,
      Value<String> currency,
      Value<String> status,
      Value<int> rowid,
    });

class $$SaverAccountsTableFilterComposer
    extends Composer<_$LocalDb, $SaverAccountsTable> {
  $$SaverAccountsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get saverId => $composableBuilder(
    column: $table.saverId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get accountNumber => $composableBuilder(
    column: $table.accountNumber,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get currency => $composableBuilder(
    column: $table.currency,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnFilters(column),
  );
}

class $$SaverAccountsTableOrderingComposer
    extends Composer<_$LocalDb, $SaverAccountsTable> {
  $$SaverAccountsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id => $composableBuilder(
    column: $table.id,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get saverId => $composableBuilder(
    column: $table.saverId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get accountNumber => $composableBuilder(
    column: $table.accountNumber,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get currency => $composableBuilder(
    column: $table.currency,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$SaverAccountsTableAnnotationComposer
    extends Composer<_$LocalDb, $SaverAccountsTable> {
  $$SaverAccountsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get saverId =>
      $composableBuilder(column: $table.saverId, builder: (column) => column);

  GeneratedColumn<String> get accountNumber => $composableBuilder(
    column: $table.accountNumber,
    builder: (column) => column,
  );

  GeneratedColumn<String> get currency =>
      $composableBuilder(column: $table.currency, builder: (column) => column);

  GeneratedColumn<String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);
}

class $$SaverAccountsTableTableManager
    extends
        RootTableManager<
          _$LocalDb,
          $SaverAccountsTable,
          LocalAccount,
          $$SaverAccountsTableFilterComposer,
          $$SaverAccountsTableOrderingComposer,
          $$SaverAccountsTableAnnotationComposer,
          $$SaverAccountsTableCreateCompanionBuilder,
          $$SaverAccountsTableUpdateCompanionBuilder,
          (
            LocalAccount,
            BaseReferences<_$LocalDb, $SaverAccountsTable, LocalAccount>,
          ),
          LocalAccount,
          PrefetchHooks Function()
        > {
  $$SaverAccountsTableTableManager(_$LocalDb db, $SaverAccountsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$SaverAccountsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$SaverAccountsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$SaverAccountsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> saverId = const Value.absent(),
                Value<String> accountNumber = const Value.absent(),
                Value<String> currency = const Value.absent(),
                Value<String> status = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => SaverAccountsCompanion(
                id: id,
                saverId: saverId,
                accountNumber: accountNumber,
                currency: currency,
                status: status,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String saverId,
                required String accountNumber,
                required String currency,
                required String status,
                Value<int> rowid = const Value.absent(),
              }) => SaverAccountsCompanion.insert(
                id: id,
                saverId: saverId,
                accountNumber: accountNumber,
                currency: currency,
                status: status,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$SaverAccountsTable, LocalAccount>(table),
                  BaseReferences<_$LocalDb, $SaverAccountsTable, LocalAccount>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$SaverAccountsTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDb,
      $SaverAccountsTable,
      LocalAccount,
      $$SaverAccountsTableFilterComposer,
      $$SaverAccountsTableOrderingComposer,
      $$SaverAccountsTableAnnotationComposer,
      $$SaverAccountsTableCreateCompanionBuilder,
      $$SaverAccountsTableUpdateCompanionBuilder,
      (
        LocalAccount,
        BaseReferences<_$LocalDb, $SaverAccountsTable, LocalAccount>,
      ),
      LocalAccount,
      PrefetchHooks Function()
    >;
typedef $$CurrenciesTableCreateCompanionBuilder = CurrenciesCompanion Function({
  required String code,
  required String name,
  required int decimalPlaces,
  Value<int> rowid,
});
typedef $$CurrenciesTableUpdateCompanionBuilder = CurrenciesCompanion Function({
  Value<String> code,
  Value<String> name,
  Value<int> decimalPlaces,
  Value<int> rowid,
});

class $$CurrenciesTableFilterComposer
    extends Composer<_$LocalDb, $CurrenciesTable> {
  $$CurrenciesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get code => $composableBuilder(
    column: $table.code,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get decimalPlaces => $composableBuilder(
    column: $table.decimalPlaces,
    builder: (column) => ColumnFilters(column),
  );
}

class $$CurrenciesTableOrderingComposer
    extends Composer<_$LocalDb, $CurrenciesTable> {
  $$CurrenciesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get code => $composableBuilder(
    column: $table.code,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get decimalPlaces => $composableBuilder(
    column: $table.decimalPlaces,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$CurrenciesTableAnnotationComposer
    extends Composer<_$LocalDb, $CurrenciesTable> {
  $$CurrenciesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get code =>
      $composableBuilder(column: $table.code, builder: (column) => column);

  GeneratedColumn<String> get name =>
      $composableBuilder(column: $table.name, builder: (column) => column);

  GeneratedColumn<int> get decimalPlaces => $composableBuilder(
    column: $table.decimalPlaces,
    builder: (column) => column,
  );
}

class $$CurrenciesTableTableManager
    extends
        RootTableManager<
          _$LocalDb,
          $CurrenciesTable,
          LocalCurrency,
          $$CurrenciesTableFilterComposer,
          $$CurrenciesTableOrderingComposer,
          $$CurrenciesTableAnnotationComposer,
          $$CurrenciesTableCreateCompanionBuilder,
          $$CurrenciesTableUpdateCompanionBuilder,
          (
            LocalCurrency,
            BaseReferences<_$LocalDb, $CurrenciesTable, LocalCurrency>,
          ),
          LocalCurrency,
          PrefetchHooks Function()
        > {
  $$CurrenciesTableTableManager(_$LocalDb db, $CurrenciesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$CurrenciesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$CurrenciesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$CurrenciesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> code = const Value.absent(),
                Value<String> name = const Value.absent(),
                Value<int> decimalPlaces = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => CurrenciesCompanion(
                code: code,
                name: name,
                decimalPlaces: decimalPlaces,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String code,
                required String name,
                required int decimalPlaces,
                Value<int> rowid = const Value.absent(),
              }) => CurrenciesCompanion.insert(
                code: code,
                name: name,
                decimalPlaces: decimalPlaces,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$CurrenciesTable, LocalCurrency>(table),
                  BaseReferences<_$LocalDb, $CurrenciesTable, LocalCurrency>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$CurrenciesTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDb,
      $CurrenciesTable,
      LocalCurrency,
      $$CurrenciesTableFilterComposer,
      $$CurrenciesTableOrderingComposer,
      $$CurrenciesTableAnnotationComposer,
      $$CurrenciesTableCreateCompanionBuilder,
      $$CurrenciesTableUpdateCompanionBuilder,
      (
        LocalCurrency,
        BaseReferences<_$LocalDb, $CurrenciesTable, LocalCurrency>,
      ),
      LocalCurrency,
      PrefetchHooks Function()
    >;
typedef $$CollectionsTableCreateCompanionBuilder =
    CollectionsCompanion Function({
      required String key,
      required String state,
      required String saverId,
      required String saverName,
      Value<String?> customerNumber,
      required String accountId,
      required String accountNumber,
      required String currency,
      required String amount,
      required DateTime collectedAt,
      Value<double?> latitude,
      Value<double?> longitude,
      Value<String?> receipt,
      Value<String?> error,
      Value<int> rowid,
    });
typedef $$CollectionsTableUpdateCompanionBuilder =
    CollectionsCompanion Function({
      Value<String> key,
      Value<String> state,
      Value<String> saverId,
      Value<String> saverName,
      Value<String?> customerNumber,
      Value<String> accountId,
      Value<String> accountNumber,
      Value<String> currency,
      Value<String> amount,
      Value<DateTime> collectedAt,
      Value<double?> latitude,
      Value<double?> longitude,
      Value<String?> receipt,
      Value<String?> error,
      Value<int> rowid,
    });

class $$CollectionsTableFilterComposer
    extends Composer<_$LocalDb, $CollectionsTable> {
  $$CollectionsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get state => $composableBuilder(
    column: $table.state,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get saverId => $composableBuilder(
    column: $table.saverId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get saverName => $composableBuilder(
    column: $table.saverName,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get customerNumber => $composableBuilder(
    column: $table.customerNumber,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get accountId => $composableBuilder(
    column: $table.accountId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get accountNumber => $composableBuilder(
    column: $table.accountNumber,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get currency => $composableBuilder(
    column: $table.currency,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get amount => $composableBuilder(
    column: $table.amount,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get collectedAt => $composableBuilder(
    column: $table.collectedAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<double> get latitude => $composableBuilder(
    column: $table.latitude,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<double> get longitude => $composableBuilder(
    column: $table.longitude,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get receipt => $composableBuilder(
    column: $table.receipt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get error => $composableBuilder(
    column: $table.error,
    builder: (column) => ColumnFilters(column),
  );
}

class $$CollectionsTableOrderingComposer
    extends Composer<_$LocalDb, $CollectionsTable> {
  $$CollectionsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get state => $composableBuilder(
    column: $table.state,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get saverId => $composableBuilder(
    column: $table.saverId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get saverName => $composableBuilder(
    column: $table.saverName,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get customerNumber => $composableBuilder(
    column: $table.customerNumber,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get accountId => $composableBuilder(
    column: $table.accountId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get accountNumber => $composableBuilder(
    column: $table.accountNumber,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get currency => $composableBuilder(
    column: $table.currency,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get amount => $composableBuilder(
    column: $table.amount,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get collectedAt => $composableBuilder(
    column: $table.collectedAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<double> get latitude => $composableBuilder(
    column: $table.latitude,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<double> get longitude => $composableBuilder(
    column: $table.longitude,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get receipt => $composableBuilder(
    column: $table.receipt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get error => $composableBuilder(
    column: $table.error,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$CollectionsTableAnnotationComposer
    extends Composer<_$LocalDb, $CollectionsTable> {
  $$CollectionsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get key =>
      $composableBuilder(column: $table.key, builder: (column) => column);

  GeneratedColumn<String> get state =>
      $composableBuilder(column: $table.state, builder: (column) => column);

  GeneratedColumn<String> get saverId =>
      $composableBuilder(column: $table.saverId, builder: (column) => column);

  GeneratedColumn<String> get saverName =>
      $composableBuilder(column: $table.saverName, builder: (column) => column);

  GeneratedColumn<String> get customerNumber => $composableBuilder(
    column: $table.customerNumber,
    builder: (column) => column,
  );

  GeneratedColumn<String> get accountId =>
      $composableBuilder(column: $table.accountId, builder: (column) => column);

  GeneratedColumn<String> get accountNumber => $composableBuilder(
    column: $table.accountNumber,
    builder: (column) => column,
  );

  GeneratedColumn<String> get currency =>
      $composableBuilder(column: $table.currency, builder: (column) => column);

  GeneratedColumn<String> get amount =>
      $composableBuilder(column: $table.amount, builder: (column) => column);

  GeneratedColumn<DateTime> get collectedAt => $composableBuilder(
    column: $table.collectedAt,
    builder: (column) => column,
  );

  GeneratedColumn<double> get latitude =>
      $composableBuilder(column: $table.latitude, builder: (column) => column);

  GeneratedColumn<double> get longitude =>
      $composableBuilder(column: $table.longitude, builder: (column) => column);

  GeneratedColumn<String> get receipt =>
      $composableBuilder(column: $table.receipt, builder: (column) => column);

  GeneratedColumn<String> get error =>
      $composableBuilder(column: $table.error, builder: (column) => column);
}

class $$CollectionsTableTableManager
    extends
        RootTableManager<
          _$LocalDb,
          $CollectionsTable,
          LocalCollection,
          $$CollectionsTableFilterComposer,
          $$CollectionsTableOrderingComposer,
          $$CollectionsTableAnnotationComposer,
          $$CollectionsTableCreateCompanionBuilder,
          $$CollectionsTableUpdateCompanionBuilder,
          (
            LocalCollection,
            BaseReferences<_$LocalDb, $CollectionsTable, LocalCollection>,
          ),
          LocalCollection,
          PrefetchHooks Function()
        > {
  $$CollectionsTableTableManager(_$LocalDb db, $CollectionsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$CollectionsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$CollectionsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$CollectionsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> key = const Value.absent(),
                Value<String> state = const Value.absent(),
                Value<String> saverId = const Value.absent(),
                Value<String> saverName = const Value.absent(),
                Value<String?> customerNumber = const Value.absent(),
                Value<String> accountId = const Value.absent(),
                Value<String> accountNumber = const Value.absent(),
                Value<String> currency = const Value.absent(),
                Value<String> amount = const Value.absent(),
                Value<DateTime> collectedAt = const Value.absent(),
                Value<double?> latitude = const Value.absent(),
                Value<double?> longitude = const Value.absent(),
                Value<String?> receipt = const Value.absent(),
                Value<String?> error = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => CollectionsCompanion(
                key: key,
                state: state,
                saverId: saverId,
                saverName: saverName,
                customerNumber: customerNumber,
                accountId: accountId,
                accountNumber: accountNumber,
                currency: currency,
                amount: amount,
                collectedAt: collectedAt,
                latitude: latitude,
                longitude: longitude,
                receipt: receipt,
                error: error,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String key,
                required String state,
                required String saverId,
                required String saverName,
                Value<String?> customerNumber = const Value.absent(),
                required String accountId,
                required String accountNumber,
                required String currency,
                required String amount,
                required DateTime collectedAt,
                Value<double?> latitude = const Value.absent(),
                Value<double?> longitude = const Value.absent(),
                Value<String?> receipt = const Value.absent(),
                Value<String?> error = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => CollectionsCompanion.insert(
                key: key,
                state: state,
                saverId: saverId,
                saverName: saverName,
                customerNumber: customerNumber,
                accountId: accountId,
                accountNumber: accountNumber,
                currency: currency,
                amount: amount,
                collectedAt: collectedAt,
                latitude: latitude,
                longitude: longitude,
                receipt: receipt,
                error: error,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$CollectionsTable, LocalCollection>(table),
                  BaseReferences<_$LocalDb, $CollectionsTable, LocalCollection>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$CollectionsTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDb,
      $CollectionsTable,
      LocalCollection,
      $$CollectionsTableFilterComposer,
      $$CollectionsTableOrderingComposer,
      $$CollectionsTableAnnotationComposer,
      $$CollectionsTableCreateCompanionBuilder,
      $$CollectionsTableUpdateCompanionBuilder,
      (
        LocalCollection,
        BaseReferences<_$LocalDb, $CollectionsTable, LocalCollection>,
      ),
      LocalCollection,
      PrefetchHooks Function()
    >;
typedef $$KeyValuesTableCreateCompanionBuilder = KeyValuesCompanion Function({
  required String key,
  required String value,
  Value<int> rowid,
});
typedef $$KeyValuesTableUpdateCompanionBuilder = KeyValuesCompanion Function({
  Value<String> key,
  Value<String> value,
  Value<int> rowid,
});

class $$KeyValuesTableFilterComposer
    extends Composer<_$LocalDb, $KeyValuesTable> {
  $$KeyValuesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get value => $composableBuilder(
    column: $table.value,
    builder: (column) => ColumnFilters(column),
  );
}

class $$KeyValuesTableOrderingComposer
    extends Composer<_$LocalDb, $KeyValuesTable> {
  $$KeyValuesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get key => $composableBuilder(
    column: $table.key,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get value => $composableBuilder(
    column: $table.value,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$KeyValuesTableAnnotationComposer
    extends Composer<_$LocalDb, $KeyValuesTable> {
  $$KeyValuesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get key =>
      $composableBuilder(column: $table.key, builder: (column) => column);

  GeneratedColumn<String> get value =>
      $composableBuilder(column: $table.value, builder: (column) => column);
}

class $$KeyValuesTableTableManager
    extends
        RootTableManager<
          _$LocalDb,
          $KeyValuesTable,
          KeyValue,
          $$KeyValuesTableFilterComposer,
          $$KeyValuesTableOrderingComposer,
          $$KeyValuesTableAnnotationComposer,
          $$KeyValuesTableCreateCompanionBuilder,
          $$KeyValuesTableUpdateCompanionBuilder,
          (KeyValue, BaseReferences<_$LocalDb, $KeyValuesTable, KeyValue>),
          KeyValue,
          PrefetchHooks Function()
        > {
  $$KeyValuesTableTableManager(_$LocalDb db, $KeyValuesTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$KeyValuesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$KeyValuesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$KeyValuesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback: ({
            Value<String> key = const Value.absent(),
            Value<String> value = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) => KeyValuesCompanion(key: key, value: value, rowid: rowid),
          createCompanionCallback: ({
            required String key,
            required String value,
            Value<int> rowid = const Value.absent(),
          }) => KeyValuesCompanion.insert(key: key, value: value, rowid: rowid),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$KeyValuesTable, KeyValue>(table),
                  BaseReferences<_$LocalDb, $KeyValuesTable, KeyValue>(
                    db,
                    table,
                    e,
                  ),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$KeyValuesTableProcessedTableManager =
    ProcessedTableManager<
      _$LocalDb,
      $KeyValuesTable,
      KeyValue,
      $$KeyValuesTableFilterComposer,
      $$KeyValuesTableOrderingComposer,
      $$KeyValuesTableAnnotationComposer,
      $$KeyValuesTableCreateCompanionBuilder,
      $$KeyValuesTableUpdateCompanionBuilder,
      (KeyValue, BaseReferences<_$LocalDb, $KeyValuesTable, KeyValue>),
      KeyValue,
      PrefetchHooks Function()
    >;

class $LocalDbManager {
  final _$LocalDb _db;
  $LocalDbManager(this._db);
  $$SaversTableTableManager get savers =>
      $$SaversTableTableManager(_db, _db.savers);
  $$SaverAccountsTableTableManager get saverAccounts =>
      $$SaverAccountsTableTableManager(_db, _db.saverAccounts);
  $$CurrenciesTableTableManager get currencies =>
      $$CurrenciesTableTableManager(_db, _db.currencies);
  $$CollectionsTableTableManager get collections =>
      $$CollectionsTableTableManager(_db, _db.collections);
  $$KeyValuesTableTableManager get keyValues =>
      $$KeyValuesTableTableManager(_db, _db.keyValues);
}
