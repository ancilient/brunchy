import 'package:brunchy/state/app_state.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('whole rupees show without decimals', () {
    expect(fmtNum(40), '40');
    expect(fmtNum(100.0), '100');
  });

  test('amounts with paise always show two decimals', () {
    expect(fmtNum(42.4), '42.40');
    expect(fmtNum(1.2), '1.20');
    expect(fmtNum(1.89), '1.89');
    expect(fmtNum(0.05), '0.05');
  });

  test('floating-point noise is rounded to paise', () {
    expect(fmtNum(40 + 1.2 + 1.2), '42.40');
    expect(fmtNum(0.1 + 0.2), '0.30');
  });
}
