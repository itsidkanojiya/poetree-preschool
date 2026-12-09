import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../core/widgets/kid_sky.dart';
import '../../core/widgets/squish.dart';
import '../fees/fee_models.dart';
import 'child_controller.dart';

/// The day at a glance on the child's home: homework still to do, this
/// month's attendance, unread notices, and fees due.
///
/// Worked out from what the home screen already holds — nothing extra is
/// asked of the school's side.
class TodayOverview {
  const TodayOverview({
    required this.pendingHomework,
    required this.attendancePercent,
    required this.unreadNotices,
    required this.feesDuePaise,
    required this.latestNotice,
  });

  factory TodayOverview.from({
    required DateTime today,
    required List<AttendanceDay> days,
    required int pendingHomework,
    required List<NoticeItem> notices,
    required int feesDuePaise,
  }) {
    // This month only. The home screen holds two months, and a figure that
    // mixes them is not "this month".
    final month =
        '${today.year.toString().padLeft(4, '0')}-'
        '${today.month.toString().padLeft(2, '0')}-';
    var counted = 0.0;
    var marked = 0;
    for (final day in days) {
      if (!day.date.startsWith(month)) continue;
      marked += 1;
      // As the school counts it: late still came; a half day is half a day.
      counted += switch (day.status) {
        'PRESENT' || 'LATE' => 1,
        'HALF_DAY' => 0.5,
        _ => 0,
      };
    }

    NoticeItem? latest;
    for (final notice in notices) {
      if (latest == null || notice.publishAt.compareTo(latest.publishAt) > 0) {
        latest = notice;
      }
    }

    return TodayOverview(
      pendingHomework: pendingHomework,
      attendancePercent: marked == 0 ? null : (counted / marked * 100).round(),
      unreadNotices: notices.where((n) => !n.readByMe).length,
      feesDuePaise: feesDuePaise,
      latestNotice: latest,
    );
  }

  final int pendingHomework;

  /// This month's attendance; null until a day of it has been marked.
  final int? attendancePercent;
  final int unreadNotices;
  final int feesDuePaise;

  /// The newest notice the school has posted, if any.
  final NoticeItem? latestNotice;
}

/// "Today's Overview": four tiles in a row, and the latest notice under them.
class TodayOverviewCard extends StatelessWidget {
  const TodayOverviewCard({
    required this.overview,
    required this.onHomework,
    required this.onAttendance,
    required this.onNotices,
    required this.onFees,
    required this.onNotice,
    super.key,
  });

  final TodayOverview overview;
  final VoidCallback onHomework;
  final VoidCallback onAttendance;
  final VoidCallback onNotices;
  final VoidCallback onFees;
  final ValueChanged<NoticeItem> onNotice;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final o = overview;
    final attendance = o.attendancePercent;
    final latest = o.latestNotice;
    const done = AppTheme.leaf;

    final tiles = [
      _Tile(
        label: 'Homework',
        icon: Icons.menu_book_rounded,
        tone: AppTheme.apricot,
        wash: AppTheme.apricotSoft,
        value: o.pendingHomework == 0 ? null : '${o.pendingHomework}',
        note: o.pendingHomework == 0 ? 'All done' : 'Pending',
        noteDone: o.pendingHomework == 0,
        onTap: onHomework,
      ),
      _Tile(
        label: 'Attendance',
        icon: Icons.event_available_rounded,
        tone: done,
        wash: AppTheme.leafSoft,
        value: attendance == null ? '—' : '$attendance%',
        note: attendance == null ? 'Not marked yet' : 'This month',
        onTap: onAttendance,
      ),
      _Tile(
        label: 'Notice',
        icon: Icons.campaign_rounded,
        tone: AppTheme.coral,
        wash: AppTheme.coralSoft,
        value: o.unreadNotices == 0 ? null : '${o.unreadNotices}',
        note: o.unreadNotices == 0 ? 'Up to date' : 'Unread',
        noteDone: o.unreadNotices == 0,
        onTap: onNotices,
      ),
      _Tile(
        label: 'Fees',
        icon: Icons.account_balance_wallet_rounded,
        tone: AppTheme.sky,
        wash: AppTheme.skySoft,
        value: o.feesDuePaise > 0 ? rupees(o.feesDuePaise) : null,
        note: o.feesDuePaise > 0 ? 'View' : 'Paid',
        noteDone: o.feesDuePaise <= 0,
        onTap: onFees,
      ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          "Today's Overview",
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w800,
          ),
        ),
        const SizedBox(height: 10),
        // One row of four, as tall as the tallest: the figures line up.
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final (index, tile) in tiles.indexed) ...[
                if (index > 0) const SizedBox(width: 8),
                Expanded(child: tile),
              ],
            ],
          ),
        ),
        if (latest != null) ...[
          const SizedBox(height: 10),
          _LatestNotice(notice: latest, onTap: () => onNotice(latest)),
        ],
      ],
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({
    required this.label,
    required this.icon,
    required this.tone,
    required this.wash,
    required this.value,
    required this.note,
    required this.onTap,
    this.noteDone = false,
  });

  final String label;
  final IconData icon;
  final Color tone;
  final Color wash;

  /// The figure; null shows a tick instead (nothing to do).
  final String? value;
  final String note;

  /// The note says all is well: shown with a tick, in green.
  final bool noteDone;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final figure = value;
    // By day the tile's own pastel and navy words; at night a wash of its
    // colour with light words, like the rest of a dark app.
    final palette = KidSkyPalette.of(context);
    final ink = palette.dark ? palette.ink : const Color(0xFF1E2230);
    return Semantics(
      container: true,
      button: true,
      label: '$label, ${figure ?? ''} $note',
      excludeSemantics: true,
      child: Squish(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 112),
          padding: const EdgeInsets.fromLTRB(6, 10, 6, 10),
          decoration: BoxDecoration(
            color: palette.dark ? palette.wash(tone) : wash,
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Icon(icon, color: tone, size: 24),
              const SizedBox(height: 4),
              if (figure != null)
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    figure,
                    maxLines: 1,
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w900,
                      color: ink,
                    ),
                  ),
                )
              else
                Icon(
                  Icons.check_circle_rounded,
                  color: AppTheme.leaf,
                  size: 28,
                ),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelMedium?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: ink,
                ),
              ),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: palette.dark
                      ? palette.card
                      : Colors.white.withValues(alpha: 0.85),
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  note,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.labelSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: noteDone ? AppTheme.leaf : tone,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The newest notice, one tap from reading it.
class _LatestNotice extends StatelessWidget {
  const _LatestNotice({required this.notice, required this.onTap});

  final NoticeItem notice;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final palette = KidSkyPalette.of(context);
    return Semantics(
      container: true,
      button: true,
      label: 'Latest school notice, ${notice.title}',
      excludeSemantics: true,
      child: Squish(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
          decoration: BoxDecoration(
            color: palette.dark
                ? palette.wash(const Color(0xFF7B5CF0))
                : const Color(0xFFF1ECFF),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Row(
            children: [
              const Icon(
                Icons.campaign_rounded,
                color: Color(0xFF7B5CF0),
                size: 30,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Latest school notice',
                      style: theme.textTheme.labelMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: palette.dark
                            ? const Color(0xFFB9A8FF)
                            : const Color(0xFF5B3FD0),
                      ),
                    ),
                    Text(
                      notice.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                        color: palette.dark
                            ? palette.ink
                            : const Color(0xFF1E2230),
                      ),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: Color(0xFF7B5CF0)),
            ],
          ),
        ),
      ),
    );
  }
}
