import 'package:brunchy/ui/festive.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('FestiveCopy', () {
    test('counts down before Christmas without wishing early', () {
      final c = FestiveCopy(DateTime(2026, 12, 16));
      expect(c.daysToChristmas, 9);
      expect(c.countdown, '9 DAYS TO CHRISTMAS');
      expect(c.tagline, contains("Season's treats"));
      expect(c.bannerTitle, isNot(contains('Merry')));
      expect(c.profileTitle, '9 days to Christmas');
    });

    test('Christmas Eve', () {
      final c = FestiveCopy(DateTime(2026, 12, 24));
      expect(c.countdown, 'CHRISTMAS EVE');
      expect(c.bannerTitle, isNot(contains('Merry')));
    });

    test('wishes Merry Christmas on the day', () {
      final c = FestiveCopy(DateTime(2026, 12, 25, 9));
      expect(c.isDay, isTrue);
      expect(c.tagline, contains('Merry Christmas'));
      expect(c.bannerTitle, contains('Merry Christmas'));
    });

    test('says happy holidays after the day', () {
      final c = FestiveCopy(DateTime(2026, 12, 28));
      expect(c.countdown, 'HAPPY HOLIDAYS');
      expect(c.tagline, contains('Happy holidays'));
    });

    test('works the same in any year', () {
      expect(FestiveCopy(DateTime(2027, 12, 20)).countdown, '5 DAYS TO CHRISTMAS');
    });
  });

  group('christmasThemeLive', () {
    test('on only when the server names Christmas', () {
      final d = DateTime(2026, 12, 16);
      expect(christmasThemeLive('Christmas', d), isTrue);
      expect(christmasThemeLive('christmas 2026', d), isTrue);
      expect(christmasThemeLive(null, d), isFalse);
      expect(christmasThemeLive('Pongal', d), isFalse);
    });

    test('never shows after 30 Dec, even if the switch is left on', () {
      expect(christmasThemeLive('Christmas', DateTime(2026, 12, 30, 23, 59)), isTrue);
      expect(christmasThemeLive('Christmas', DateTime(2026, 12, 31)), isFalse);
      expect(christmasThemeLive('Christmas', DateTime(2027, 1, 2)), isFalse);
      expect(christmasThemeLive('Christmas', DateTime(2027, 11, 30)), isFalse);
    });

    test('works again next year', () {
      expect(christmasThemeLive('Christmas', DateTime(2027, 12, 16)), isTrue);
    });
  });
}
