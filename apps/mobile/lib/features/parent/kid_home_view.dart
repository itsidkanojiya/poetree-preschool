import 'dart:async';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/assets/app_assets.dart';
import '../../core/routes/app_pages.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/art.dart';
import '../../core/widgets/async_view.dart';
import '../../core/widgets/kid_ui.dart';
import '../../core/widgets/squish.dart';
import '../announcements/announcements_view.dart';
import '../games/games_hub_view.dart';
import '../messages/chats.dart';
import '../messages/family_messages.dart';
import '../notifications/inbox_controller.dart';
import '../tracing_module/tracing_module_views.dart';
import 'child_controller.dart';
import 'children_controller.dart';
import 'parent_home_view.dart';
import 'today_overview.dart';

/// The child's front page.
///
/// Their face and class at the top, the day at a glance, then a picture tile
/// for everything a family opens. A tile carries its name and, when something
/// is waiting, a count.
class KidHome extends StatelessWidget {
  const KidHome({
    required this.child,
    required this.children,
    this.switcher,
    super.key,
  });

  final ChildController child;
  final ChildrenController children;

  /// The row of faces, for a family with more than one child here.
  final Widget? switcher;

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      final selected = children.selected;
      if (selected == null) return const SizedBox.shrink();

      final homeworkDue = child.homework.where((h) => h.isOutstanding).length;
      final unreadNotices = child.notices.where((n) => !n.readByMe).length;
      final attendance = child.attendance.value;
      final due = child.ledger.value?.outstandingInPaise ?? 0;

      final args = {'studentId': selected.id, 'childName': selected.firstName};
      final chatUnread = Get.isRegistered<ChatsController>()
          ? Get.find<ChatsController>().unreadTotal
          : 0;

      final features = <_Feature>[
        _Feature(
          label: 'My Books',
          art: AppIcons.subjects,
          color: const Color(0xFF3FA9F5),
          onTap: () => children.tab.value = ChildrenController.learningTab,
        ),
        // Only while the publisher has the module on. Off removes the tile
        // outright rather than greying it: there is nothing behind it.
        if (child.tracingEnabled.value)
          _Feature(
            label: 'Tracing',
            art: AppIcons.tracing,
            color: const Color(0xFF7B5CF0),
            onTap: () => openTracing(
              studentId: selected.id,
              childName: selected.firstName,
            ),
          ),
        _Feature(
          label: 'Homework',
          art: AppIcons.homework,
          color: const Color(0xFFFF9F43),
          badge: homeworkDue,
          onTap: () => openParentPage(ParentPage.homework),
        ),
        _Feature(
          label: 'Announcement',
          art: AppIcons.announcement,
          color: const Color(0xFFF0648C),
          badge: unreadNotices,
          onTap: () => openParentPage(ParentPage.notices),
        ),
        _Feature(
          label: 'Gallery',
          art: AppIcons.gallery,
          color: const Color(0xFF2EC4A0),
          onTap: () => Get.toNamed<void>(AppRoutes.gallery, arguments: args),
        ),
        _Feature(
          label: 'Attendance',
          art: AppIcons.attendance,
          color: AppTheme.leaf,
          onTap: () => openParentPage(ParentPage.attendance),
        ),
        _Feature(
          label: 'Fees',
          art: AppIcons.fees,
          color: const Color(0xFFEC4899),
          onTap: () => openParentPage(ParentPage.fees),
        ),
        _Feature(
          label: 'Chat',
          art: AppIcons.notifications,
          color: const Color(0xFF38BDF8),
          badge: chatUnread,
          onTap: () => Get.toNamed<void>(AppRoutes.chats),
        ),
        // Like Tracing: gone while the publisher has the games off.
        if (child.gamesEnabled.value)
          _Feature(
            label: 'Games',
            art: AppIcons.game,
            color: const Color(0xFF7B5CF0),
            onTap: () => openGames(
              studentId: selected.id,
              childName: selected.firstName,
            ),
          ),
      ];

      return RefreshIndicator(
        onRefresh: () async {
          if (Get.isRegistered<FamilyMessagesController>()) {
            unawaited(Get.find<FamilyMessagesController>().load());
          }
          await child.load();
        },
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            _Header(
              name: selected.fullName,
              firstName: selected.firstName,
              classLabel: selected.classroomLabel,
              photoPath: selected.photoPath,
              onProfile: () =>
                  children.tab.value = ChildrenController.settingsTab,
            ),
            ?switcher,
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 18, 16, 28),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // A message from the school stays on top until it is opened.
                  if (Get.isRegistered<FamilyMessagesController>())
                    FamilyMessageBanners(
                      controller: Get.find<FamilyMessagesController>(),
                      studentId: selected.id,
                    ),
                  // The day at a glance, each figure one tap from its page.
                  TodayOverviewCard(
                    overview: TodayOverview.from(
                      today: DateTime.now(),
                      days: attendance?.days ?? const [],
                      pendingHomework: homeworkDue,
                      notices: child.notices,
                      feesDuePaise: due,
                    ),
                    onHomework: () => openParentPage(ParentPage.homework),
                    onAttendance: () => openParentPage(ParentPage.attendance),
                    onNotices: () => openParentPage(ParentPage.notices),
                    onFees: () => openParentPage(ParentPage.fees),
                    onNotice: (notice) => Get.to<void>(
                      () =>
                          AnnouncementDetailView(notice: notice, child: child),
                    ),
                  ),
                  const SizedBox(height: 22),
                  // No separate 2D & 3D banner: a chapter's video is in its
                  // subject, with its pages and activities, under Subjects.
                  const _SectionTitle('Explore'),
                  const SizedBox(height: 10),
                  GridView(
                    padding: EdgeInsets.zero,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 3,
                      mainAxisSpacing: 12,
                      crossAxisSpacing: 12,
                      // The picture and one line of name, however narrow the
                      // phone or large its text.
                      mainAxisExtent:
                          _FeatureCard.artSize +
                          18 +
                          MediaQuery.textScalerOf(context).scale(24),
                    ),
                    children: [
                      for (final feature in features)
                        _FeatureCard(feature: feature),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      );
    });
  }
}

class _Feature {
  const _Feature({
    required this.label,
    required this.art,
    required this.color,
    required this.onTap,
    this.badge = 0,
  });

  final String label;

  /// One of [AppIcons].
  final String art;
  final Color color;
  final VoidCallback onTap;
  final int badge;
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: Theme.of(
        context,
      ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
    );
  }
}

/// The child's face, name and class, and the bell.
class _Header extends StatelessWidget {
  const _Header({
    required this.name,
    required this.firstName,
    required this.classLabel,
    required this.photoPath,
    required this.onProfile,
  });

  final String name;
  final String firstName;
  final String? classLabel;
  final String? photoPath;
  final VoidCallback onProfile;

  String get _greeting {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final top = MediaQuery.paddingOf(context).top;

    return Container(
      padding: EdgeInsets.fromLTRB(16, top + 14, 12, 22),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: KidPalette.header,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(30)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Squish(
              onTap: onProfile,
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(3),
                    decoration: const BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                    ),
                    child: InitialsAvatar(
                      name: name,
                      radius: 28,
                      photoPath: photoPath,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _greeting,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: Colors.white.withValues(alpha: 0.85),
                          ),
                        ),
                        Text(
                          'Hi, $firstName!',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleLarge?.copyWith(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        if (classLabel != null) ...[
                          const SizedBox(height: 4),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.2),
                              borderRadius: BorderRadius.circular(99),
                            ),
                            child: Text(
                              classLabel!,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const _Bell(),
        ],
      ),
    );
  }
}

/// The pack's bell, with the unread count, opening the inbox.
class _Bell extends StatelessWidget {
  const _Bell();

  @override
  Widget build(BuildContext context) {
    Widget bell(int unread) => Semantics(
      button: true,
      label: unread > 0 ? 'Messages, $unread unread' : 'Messages',
      child: Squish(
        onTap: () => Get.toNamed<void>(AppRoutes.inbox),
        child: SizedBox(
          width: 54,
          height: 54,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                width: 54,
                height: 54,
                padding: const EdgeInsets.all(8),
                decoration: const BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                ),
                child: const ArtIcon(AppIcons.notifications, size: 38),
              ),
              if (unread > 0)
                Positioned(
                  right: -2,
                  top: -2,
                  child: Container(
                    constraints: const BoxConstraints(minWidth: 22),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 5,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.coral,
                      borderRadius: BorderRadius.circular(99),
                      border: Border.all(color: Colors.white, width: 2),
                    ),
                    child: Text(
                      unread > 99 ? '99+' : '$unread',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );

    if (!Get.isRegistered<InboxController>()) return bell(0);
    final inbox = Get.find<InboxController>();
    return Obx(() => bell(inbox.unread.value));
  }
}

class _FeatureCard extends StatelessWidget {
  const _FeatureCard({required this.feature});

  static const double artSize = 86;

  final _Feature feature;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Squish(
      onTap: feature.onTap,
      // The picture is the tile: a drawn, rounded, coloured square. The pale
      // card this used to sit in would only have framed it, so the art is
      // given the whole space and the shadow is the card's only survivor.
      child: Container(
        padding: const EdgeInsets.fromLTRB(2, 2, 2, 8),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(22),
                    boxShadow: [
                      BoxShadow(
                        color: feature.color.withValues(
                          alpha: isDark ? 0.0 : 0.22,
                        ),
                        blurRadius: 12,
                        offset: const Offset(0, 5),
                      ),
                    ],
                  ),
                  child: ArtIcon(feature.art, size: artSize),
                ),
                if (feature.badge > 0)
                  Positioned(
                    right: -6,
                    top: -4,
                    child: Container(
                      constraints: const BoxConstraints(minWidth: 20),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 5,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppTheme.coral,
                        borderRadius: BorderRadius.circular(99),
                        border: Border.all(color: Colors.white, width: 2),
                      ),
                      child: Text(
                        feature.badge > 9 ? '9+' : '${feature.badge}',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            // Shrunk rather than cut: "Announcement" is the longest word on
            // the page and must still be read whole on a narrow phone.
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                feature.label,
                maxLines: 1,
                style: theme.textTheme.labelLarge?.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
