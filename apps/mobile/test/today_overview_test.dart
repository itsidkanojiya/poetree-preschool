import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:poetree_school/features/parent/child_controller.dart';
import 'package:poetree_school/features/parent/today_overview.dart';

/// Today's Overview on the child's home: homework still to do, this month's
/// attendance, unread notices and fees due — each one tap from its page.

AttendanceDay _day(String date, String status) =>
    AttendanceDay(date: date, status: status);

NoticeItem _notice(String id, String title, String at, {bool read = false}) =>
    NoticeItem(
      id: id,
      title: title,
      body: '',
      type: 'GENERAL',
      publishAt: at,
      pinned: false,
      readByMe: read,
    );

void main() {
  final today = DateTime(2026, 12, 7);

  group('the figures', () {
    test('attendance counts this month only, as the school counts it', () {
      final overview = TodayOverview.from(
        today: today,
        days: [
          // Last month: not this month's figure.
          _day('2026-11-28', 'ABSENT'),
          _day('2026-11-29', 'ABSENT'),
          // This month: present, late (came), half day (half), absent.
          _day('2026-12-01', 'PRESENT'),
          _day('2026-12-02', 'LATE'),
          _day('2026-12-03', 'HALF_DAY'),
          _day('2026-12-04', 'ABSENT'),
        ],
        pendingHomework: 2,
        notices: const [],
        feesDuePaise: 0,
      );
      // (1 + 1 + 0.5) / 4 = 62.5 → 63.
      expect(overview.attendancePercent, 63);
    });

    test('no day marked this month is no figure, not 0%', () {
      final overview = TodayOverview.from(
        today: today,
        days: [_day('2026-11-28', 'PRESENT')],
        pendingHomework: 0,
        notices: const [],
        feesDuePaise: 0,
      );
      expect(overview.attendancePercent, isNull);
    });

    test('unread notices are counted, and the newest is the latest', () {
      final overview = TodayOverview.from(
        today: today,
        days: const [],
        pendingHomework: 0,
        notices: [
          _notice('n1', 'Sports day', '2026-11-20T09:00:00.000Z', read: true),
          _notice('n2', 'Annual Day practice', '2026-12-05T09:00:00.000Z'),
          _notice('n3', 'Holiday', '2026-12-01T09:00:00.000Z'),
        ],
        feesDuePaise: 0,
      );
      expect(overview.unreadNotices, 2);
      expect(overview.latestNotice?.title, 'Annual Day practice');
    });
  });

  group('the tiles', () {
    Future<List<String>> pump(
      WidgetTester tester,
      TodayOverview overview,
    ) async {
      final opened = <String>[];
      await tester.binding.setSurfaceSize(const Size(400, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: TodayOverviewCard(
              overview: overview,
              onHomework: () => opened.add('homework'),
              onAttendance: () => opened.add('attendance'),
              onNotices: () => opened.add('notices'),
              onFees: () => opened.add('fees'),
              onNotice: (notice) => opened.add('notice ${notice.id}'),
            ),
          ),
        ),
      );
      return opened;
    }

    testWidgets('show each figure, and open its page', (tester) async {
      final opened = await pump(
        tester,
        TodayOverview.from(
          today: today,
          days: [_day('2026-12-01', 'PRESENT'), _day('2026-12-02', 'PRESENT')],
          pendingHomework: 2,
          notices: [_notice('n2', 'Annual Day practice', '2026-12-05')],
          feesDuePaise: 250000,
        ),
      );

      expect(find.text("Today's Overview"), findsOneWidget);
      expect(find.text('2'), findsOneWidget);
      expect(find.text('Pending'), findsOneWidget);
      expect(find.text('100%'), findsOneWidget);
      expect(find.text('This month'), findsOneWidget);
      expect(find.text('1'), findsOneWidget);
      expect(find.text('Unread'), findsOneWidget);
      expect(find.text('₹2,500'), findsOneWidget);
      expect(find.text('View'), findsOneWidget);
      expect(find.text('Annual Day practice'), findsOneWidget);

      await tester.tap(find.text('Homework'));
      await tester.tap(find.text('Attendance'));
      await tester.tap(find.text('Notice'));
      await tester.tap(find.text('Fees'));
      await tester.tap(find.text('Annual Day practice'));
      expect(opened, [
        'homework',
        'attendance',
        'notices',
        'fees',
        'notice n2',
      ]);
    });

    testWidgets('say all done, paid and not marked yet when there is nothing', (
      tester,
    ) async {
      await pump(
        tester,
        TodayOverview.from(
          today: today,
          days: const [],
          pendingHomework: 0,
          notices: const [],
          feesDuePaise: 0,
        ),
      );

      expect(find.text('All done'), findsOneWidget);
      expect(find.text('Not marked yet'), findsOneWidget);
      expect(find.text('Up to date'), findsOneWidget);
      expect(find.text('Paid'), findsOneWidget);
      // No notice yet: no strip for it.
      expect(find.text('Latest school notice'), findsNothing);
    });

    testWidgets('fit a small phone without overflowing', (tester) async {
      await tester.binding.setSurfaceSize(const Size(320, 700));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Padding(
              padding: const EdgeInsets.all(16),
              child: TodayOverviewCard(
                overview: TodayOverview.from(
                  today: today,
                  days: const [],
                  pendingHomework: 12,
                  notices: [_notice('n1', 'A long notice title', '2026-12-05')],
                  feesDuePaise: 12345600,
                ),
                onHomework: () {},
                onAttendance: () {},
                onNotices: () {},
                onFees: () {},
                onNotice: (_) {},
              ),
            ),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      expect(find.text('₹1,23,456'), findsOneWidget);
    });
  });
}
