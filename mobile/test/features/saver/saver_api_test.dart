import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/features/auth/forgot_password_screen.dart';
import 'package:luaw/features/saver/notifications/messages_screen.dart';
import 'package:luaw/features/saver/saver_api.dart';
import 'package:luaw/features/saver/withdraw_request/withdrawals_screen.dart';

import '../../support/fake_server.dart';

void main() {
  test('months move across years', () {
    expect(shiftMonth('2026-12', 1), '2027-01');
    expect(shiftMonth('2027-01', -1), '2026-12');
    expect(shiftMonth('2026-05', -1), '2026-04');
    expect(monthName('2026-12'), 'December 2026');
  });

  test('an account can be withdrawn from while active with money free', () {
    MyAccount account({String status = 'ACTIVE', String available = '0'}) =>
        MyAccount.fromJson(myAccountJson(status: status, available: available));
    expect(account(available: '1000').canWithdraw, isTrue);
    expect(account(available: '0.50').canWithdraw, isTrue);
    expect(account().canWithdraw, isFalse);
    expect(account(available: '0.00').canWithdraw, isFalse);
    expect(account(status: 'FROZEN', available: '1000').canWithdraw, isFalse);
  });

  test('messages lead to the screen their ids name', () {
    Message m(Map<String, dynamic>? data) =>
        Message.fromJson(messageJson(data: data));
    expect(linkFor(m({'withdrawalId': 'w'}))?.to, '/saver/withdrawals');
    expect(
      linkFor(m({'accountId': 'a', 'month': '2026-11'}))?.to,
      '/saver/accounts/a/statement?month=2026-11',
    );
    expect(linkFor(m({'accountId': 'a'}))?.to, '/saver/accounts/a');
    expect(linkFor(m({'announcementId': 'x'})), isNull);
    expect(linkFor(m(null)), isNull);
  });

  test('each request says what happens next', () {
    MyWithdrawal w(String status, {Map<String, dynamic>? payout}) =>
        MyWithdrawal.fromJson(
          myWithdrawalJson(
            status: status,
            rejectionReason: 'Not enough saved',
            payout: payout,
          ),
        );
    expect(nextStep(w('PENDING')), contains('approve'));
    expect(nextStep(w('APPROVED')), contains('Collect the cash'));
    expect(
      nextStep(
        w(
          'PAID',
          payout: {
            'receiptNumber': 'WD-1',
            'paidOutAt': null,
            'balanceAfterFormatted': null,
          },
        ),
      ),
      'Paid out. Receipt WD-1.',
    );
    expect(nextStep(w('REJECTED')), 'Not approved: Not enough saved');
    expect(w('APPROVED').open, isTrue);
    expect(w('PAID').open, isFalse);
  });

  test('a phone typed the local way is sent as +256', () {
    expect(resetIdentifier('0700 123 456'), '+256700123456');
    expect(resetIdentifier(' C000000123 '), 'C000000123');
    expect(resetIdentifier('jane.saver'), 'jane.saver');
    expect(resetIdentifier('jane@example.com'), 'jane@example.com');
  });
}
