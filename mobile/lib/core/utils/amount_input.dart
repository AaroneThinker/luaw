import 'package:flutter/services.dart';

import 'format.dart';

/// Puts commas in an amount box as the Admin types: "3500" shows as
/// "3,500". Read the value back with `parseAmountInput`.
class AmountInputFormatter extends TextInputFormatter {
  AmountInputFormatter(this.decimals);

  final int decimals;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final text = formatAmountInput(newValue.text, decimals);
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}
