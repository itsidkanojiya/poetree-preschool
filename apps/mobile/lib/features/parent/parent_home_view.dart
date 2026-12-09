import 'dart:async';

import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../core/routes/app_pages.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/async_view.dart';
import '../../core/widgets/kid_sky.dart';
import '../../core/widgets/kid_ui.dart';
import '../auth/auth_controller.dart';
import '../fees/fees_ui.dart';
import '../fees/fees_view.dart';
import '../notifications/inbox_controller.dart';
import '../notifications/inbox_view.dart';
import 'child_controller.dart';
import 'homework_detail_view.dart';
import 'children_controller.dart';
import 'parent_tab_bar.dart';
import 'id_card_view.dart';
import '../books/book_subjects_view.dart';
import '../animation/films_watched_card.dart';
import '../results/certificates_view.dart';
import '../announcements/announcements_view.dart';
import '../settings/settings_view.dart';
import '../attendance/attendance_calendar_view.dart';
import '../results/report_cards_view.dart';
import 'kid_home_view.dart';

final _money = NumberFormat.currency(
  locale: 'en_IN',
  symbol: '₹',
  decimalDigits: 0,
);

String _rupees(int paise) => _money.format(paise / 100);

String _day(String iso) {
  final date = DateTime.tryParse(iso);
  return date == null ? iso : DateFormat('d MMM').format(date);
}

/// The parent's home.
///
/// A child is chosen by tapping a face, never by typing or logging in as them —
/// students hold no credentials anywhere in this platform. A parent with one
/// child never sees a picker at all.
class ParentHomeView extends StatelessWidget {
  const ParentHomeView({super.key});

  @override
  Widget build(BuildContext context) {
    final children = Get.find<ChildrenController>();
    final child = Get.find<ChildController>();

    // The home tab draws its own header — the child's face and the bell — so
    // it has no bar above it. Every other tab says where it is. Absent rather
    // than empty: an empty bar still takes its height.
    return Obx(() => _shell(children, child));
  }

  Widget _shell(ChildrenController children, ChildController child) {
    final tab = children.tab.value;

    // The tabs are one page, so the phone's back button had nothing to go
    // back to and closed the app — from "My Books" on Home (which moves to
    // Learning), from Progress, from Settings. Back on a tab goes Home first,
    // the way the bottom bar reads; only Home lets the app close.
    return PopScope(
      canPop: tab == ChildrenController.homeTab,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) children.tab.value = ChildrenController.homeTab;
      },
      child: _tabs(children, child, tab),
    );
  }

  Widget _tabs(ChildrenController children, ChildController child, int tab) {
    return Scaffold(
      // Home and Settings draw their own headers — the child's face and the
      // bell — so they have no bar above them. The other tabs say where they
      // are. Absent rather than empty: an empty bar still takes its height.
      appBar:
          tab == ChildrenController.homeTab ||
              tab == ChildrenController.learningTab ||
              tab == ChildrenController.progressTab ||
              tab == ChildrenController.settingsTab
          ? null
          : AppBar(
              title: Text(switch (tab) {
                ChildrenController.learningTab => 'Learning',
                ChildrenController.progressTab => 'Progress',
                _ => 'Settings',
              }),
              actions: [
                InboxButton(onOpen: () => Get.toNamed<void>(AppRoutes.inbox)),
              ],
            ),
      body: Obx(() {
        if (children.isLoading.value) {
          return const Center(child: CircularProgressIndicator());
        }

        if (children.children.isEmpty) {
          return AsyncView(
            isLoading: false,
            error: children.error.value,
            isEmpty: true,
            onRetry: children.load,
            emptyTitle: 'No children linked yet',
            emptyMessage:
                'The school links your children to your account. Ask the office if this looks wrong.',
            builder: (_) => const SizedBox.shrink(),
          );
        }

        // Read here, inside the Obx closure, and NOT inside AsyncView's
        // builder. That builder runs when AsyncView itself builds, which is
        // outside this closure — so the tab was read outside the reactive
        // scope, nothing subscribed to it, and tapping the bottom bar moved
        // the highlight while the page underneath stayed put.
        final tab = children.tab.value;

        return Column(
          children: [
            // On Home, Learning and Settings the switcher sits inside the
            // header instead.
            if (children.children.length > 1 &&
                tab != ChildrenController.homeTab &&
                tab != ChildrenController.learningTab &&
                tab != ChildrenController.progressTab &&
                tab != ChildrenController.settingsTab)
              _ChildSwitcher(children: children),
            Expanded(
              child: AsyncView(
                isLoading: child.isLoading.value,
                error: child.error.value,
                isEmpty: false,
                onRetry: child.load,
                builder: (context) => switch (tab) {
                  ChildrenController.homeTab => KidHome(
                    child: child,
                    children: children,
                    switcher: children.children.length > 1
                        ? _ChildSwitcher(children: children)
                        : null,
                  ),
                  ChildrenController.learningTab => _LearnTab(
                    children: children,
                    switcher: children.children.length > 1
                        ? _ChildSwitcher(children: children)
                        : null,
                  ),
                  ChildrenController.progressTab => _ProgressTab(
                    child: child,
                    children: children,
                    switcher: children.children.length > 1
                        ? _ChildSwitcher(children: children)
                        : null,
                  ),
                  _ => _ProfileTab(
                    child: child,
                    children: children,
                    switcher: children.children.length > 1
                        ? _ChildSwitcher(children: children)
                        : null,
                  ),
                },
              ),
            ),
          ],
        );
      }),
      bottomNavigationBar: Builder(
        builder: (context) => Obx(
          // A phone gets the designed bar. Anything wider — a tablet, a big
          // screen — keeps the standard one below, untouched.
          () => MediaQuery.sizeOf(context).shortestSide < 600
              ? ParentTabBar(
                  selected: children.tab.value,
                  onSelect: (index) => children.tab.value = index,
                )
              : NavigationBar(
                  selectedIndex: children.tab.value,
                  onDestinationSelected: (index) => children.tab.value = index,
                  destinations: const [
                    NavigationDestination(
                      icon: Icon(Icons.home_outlined),
                      selectedIcon: Icon(Icons.home_rounded),
                      label: 'Home',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.school_outlined),
                      selectedIcon: Icon(Icons.school_rounded),
                      label: 'Learning',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.insights_outlined),
                      selectedIcon: Icon(Icons.insights_rounded),
                      label: 'Progress',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.settings_outlined),
                      selectedIcon: Icon(Icons.settings_rounded),
                      label: 'Settings',
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}

/// The books, in a tab of their own: subjects first, then a subject's books,
/// each opening to read as it was printed.
///
/// This was a card on the home page, behind everything a parent reads first.
/// It is the only thing in the app a child does, so it gets a place on the bar.
class _LearnTab extends StatelessWidget {
  const _LearnTab({required this.children, this.switcher});

  final ChildrenController children;

  /// The row of faces, for a family with more than one child here.
  final Widget? switcher;

  @override
  Widget build(BuildContext context) {
    final selected = children.selected;
    if (selected == null) {
      return const Center(child: Text('Choose a child first.'));
    }

    // Rebuilt when the chosen child changes, so the books are always theirs:
    // two children at one school can be in different years with different books.
    return BookSubjectsEmbedded(
      key: ValueKey(selected.id),
      studentId: selected.id,
      childName: selected.firstName,
      switcher: switcher,
      bell: InboxButton(onOpen: () => Get.toNamed<void>(AppRoutes.inbox)),
    );
  }
}

/// Everything a parent looks up rather than checks.
///
/// Fees used to sit on the bottom bar between attendance and notices, which put
/// money one thumb away at all times in an app that is handed to a four-year-old
/// to play in. It lives here with the rest of the office business.
class _ProfileTab extends StatelessWidget {
  const _ProfileTab({
    required this.child,
    required this.children,
    this.switcher,
  });

  final ChildController child;
  final ChildrenController children;

  /// Which child, for a family with more than one.
  final Widget? switcher;

  @override
  Widget build(BuildContext context) {
    final auth = Get.find<AuthController>();
    final selected = children.selected;
    final due = child.ledger.value?.outstandingInPaise ?? 0;

    return FeeBackdrop(
      child: SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 640),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
              children: [
                const _SettingsHeader(),
                ?switcher,
                if (selected != null) ...[
                  _ProfileCard(selected: selected, children: children),
                  const SizedBox(height: 12),
                ],
                _MenuCard(
                  icon: 'fees',
                  color: FeeInk.rose,
                  wash: const Color(0xFFFFEEF1),
                  title: 'Fees',
                  subtitle: due > 0
                      ? '${_rupees(due)} due · View fee details'
                      : 'View fee details and payment status',
                  onTap: selected == null
                      ? null
                      : () => openFees(
                          studentId: selected.id,
                          childName: selected.firstName,
                        ),
                ),
                _MenuCard(
                  icon: 'notices',
                  color: FeeInk.amber,
                  wash: const Color(0xFFFFF6E5),
                  title: 'Announcements',
                  subtitle: 'News and reminders from the school',
                  onTap: () =>
                      Get.to<void>(() => AnnouncementsView(child: child)),
                ),
                if (selected?.classroomId != null) ...[
                  _MenuCard(
                    icon: 'timetable',
                    color: FeeInk.sky,
                    wash: const Color(0xFFEDF4FF),
                    title: 'Timetable',
                    subtitle: 'Your class schedule',
                    onTap: () => Get.toNamed<void>(
                      AppRoutes.timetable,
                      arguments: {'classroomId': selected!.classroomId},
                    ),
                  ),
                  _MenuCard(
                    icon: 'class_stream',
                    color: FeeInk.violet,
                    wash: const Color(0xFFF3EEFF),
                    title: 'Class Stream',
                    subtitle: 'Updates, photos and materials',
                    onTap: () => Get.toNamed<void>(
                      AppRoutes.stream,
                      arguments: {'classroomId': selected!.classroomId},
                    ),
                  ),
                ],
                if (selected != null) ...[
                  _MenuCard(
                    icon: 'id_card',
                    color: FeeInk.mint,
                    wash: const Color(0xFFEAFAF1),
                    title: 'ID Card',
                    subtitle: 'View your digital ID card',
                    onTap: () => Get.to<void>(
                      () => const IdCardView(),
                      binding: BindingsBuilder(() {
                        Get.put<IdCardController>(
                          IdCardController(
                            studentId: selected.id,
                            childName: selected.firstName,
                          ),
                        );
                      }),
                    ),
                  ),
                  _MenuCard(
                    icon: 'certificate',
                    color: FeeInk.amber,
                    wash: const Color(0xFFFFF7E6),
                    title: 'Certificates',
                    subtitle: 'Your achievements and awards',
                    onTap: () => openParentPage(ParentPage.certificates),
                  ),
                ],
                _MenuCard(
                  icon: 'settings',
                  color: const Color(0xFF6366F1),
                  wash: const Color(0xFFF0EFFF),
                  title: 'App Settings',
                  subtitle: 'Appearance, privacy and your account',
                  onTap: () => Get.to<void>(() => const SettingsView()),
                ),
                const SizedBox(height: 10),
                _SignOutButton(onPressed: auth.signOut),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// "Settings", a line under it, the child waving, and the bell.
class _SettingsHeader extends StatelessWidget {
  const _SettingsHeader();

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    return SizedBox(
      height: 168,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            right: 40,
            top: 6,
            bottom: 0,
            child: Image.asset(
              'assets/images/characters/waving_kid.png',
              fit: BoxFit.contain,
              excludeFromSemantics: true,
            ),
          ),
          Positioned(
            left: 4,
            top: 18,
            right: 150,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Settings',
                  style: TextStyle(
                    fontSize: 32,
                    fontWeight: FontWeight.w800,
                    color: palette.dark ? palette.ink : FeeInk.ink,
                    height: 1.1,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Manage your account and app preferences',
                  style: TextStyle(
                    fontSize: 15,
                    color: palette.dark
                        ? palette.quiet
                        : const Color(0xFF4A5180),
                  ),
                ),
              ],
            ),
          ),
          const Positioned(right: 0, top: 6, child: _Bell()),
        ],
      ),
    );
  }
}

/// The bell, with how many messages are unread.
class _Bell extends StatelessWidget {
  const _Bell();

  @override
  Widget build(BuildContext context) {
    void open() => Get.toNamed<void>(AppRoutes.inbox);
    final bell = FeeIcon('notification', size: 26, color: Color(0xFF2747C8));
    if (!Get.isRegistered<InboxController>()) {
      return FeeRoundButton(label: 'Messages', onTap: open, child: bell);
    }
    final inbox = Get.find<InboxController>();
    return Obx(() {
      final count = inbox.unread.value;
      return Stack(
        clipBehavior: Clip.none,
        children: [
          FeeRoundButton(
            label: count > 0 ? 'Messages, $count unread' : 'Messages',
            onTap: open,
            child: bell,
          ),
          if (count > 0)
            Positioned(
              top: -2,
              right: -2,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                constraints: const BoxConstraints(minWidth: 19),
                decoration: BoxDecoration(
                  color: const Color(0xFFFF5A1F),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.white, width: 1.5),
                ),
                child: Text(
                  count > 99 ? '99+' : '$count',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ),
        ],
      );
    });
  }
}

/// The child: their photo — tap it to change it — their name and class.
class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.selected, required this.children});

  final Child selected;
  final ChildrenController children;

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 14, 14),
      decoration: BoxDecoration(
        color: palette.card,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: palette.dark ? palette.line : const Color(0xFFE6EAF4),
        ),
        boxShadow: palette.dark ? null : FeeInk.lift(),
      ),
      child: Row(
        children: [
          _ChildPhoto(child: selected, children: children),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  selected.fullName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                    color: palette.dark ? palette.ink : FeeInk.ink,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  [
                    if (selected.classroomLabel != null)
                      selected.classroomLabel!,
                    'Tap the photo to change it',
                  ].join(' · '),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    color: palette.dark ? palette.quiet : FeeInk.muted,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// One of Settings' rows: a tinted card, its icon on a soft tile, and a
/// coloured arrow.
class _MenuCard extends StatelessWidget {
  const _MenuCard({
    required this.icon,
    required this.color,
    required this.wash,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final String icon;
  final Color color;
  final Color wash;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    // By day the row's own pastel; at night a wash of its colour that still
    // reads, with light words — not a pastel card on a dark page.
    final palette = KidSkyPalette.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Semantics(
        button: true,
        label: '$title. $subtitle',
        excludeSemantics: true,
        child: Material(
          color: palette.dark ? palette.wash(color) : wash,
          borderRadius: BorderRadius.circular(24),
          child: InkWell(
            borderRadius: BorderRadius.circular(24),
            onTap: onTap,
            child: Container(
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(24),
                border: Border.all(color: color.withValues(alpha: 0.16)),
              ),
              child: Row(
                children: [
                  Container(
                    width: 58,
                    height: 58,
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(18),
                    ),
                    alignment: Alignment.center,
                    child: FeeIcon(icon, size: 28, color: color),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: palette.dark ? palette.ink : FeeInk.ink,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          subtitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13.5,
                            color: palette.dark
                                ? palette.quiet
                                : const Color(0xFF4A5180),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    width: 30,
                    height: 30,
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.75),
                      shape: BoxShape.circle,
                    ),
                    alignment: Alignment.center,
                    child: const FeeIcon(
                      'chevron_right',
                      size: 18,
                      color: Colors.white,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SignOutButton extends StatelessWidget {
  const _SignOutButton({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    const red = Color(0xFFF0442A);
    return SizedBox(
      height: 58,
      child: OutlinedButton.icon(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          backgroundColor: KidSkyPalette.of(context).dark
              ? red.withValues(alpha: 0.12)
              : const Color(0xFFFFF7F5),
          foregroundColor: red,
          side: const BorderSide(color: red, width: 1.4),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22),
          ),
        ),
        icon: const Icon(Icons.logout_rounded, size: 24),
        label: const Text(
          'Sign Out',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
        ),
      ),
    );
  }
}

/// The child's face, with a camera on it: tap to take or choose their
/// photograph, or take it off. It is the face on the home page, the class
/// register and the ID card, so the family can keep it up to date.
class _ChildPhoto extends StatefulWidget {
  const _ChildPhoto({required this.child, required this.children});

  final Child child;
  final ChildrenController children;

  @override
  State<_ChildPhoto> createState() => _ChildPhotoState();
}

class _ChildPhotoState extends State<_ChildPhoto> {
  bool _saving = false;

  Future<void> _change() async {
    final hasPhoto = widget.child.photoPath != null;
    final choice = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Text(
                '${widget.child.firstName}’s photo',
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ),
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('Take a photo'),
              onTap: () => Navigator.pop(context, 'camera'),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Choose from gallery'),
              onTap: () => Navigator.pop(context, 'gallery'),
            ),
            if (hasPhoto)
              ListTile(
                leading: const Icon(Icons.delete_outline_rounded),
                title: const Text('Remove photo'),
                onTap: () => Navigator.pop(context, 'remove'),
              ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (choice == null || !mounted) return;

    String? path;
    if (choice != 'remove') {
      // A face, not a poster: small enough to send on a school's wifi and
      // still sharp on the ID card.
      final picked = await ImagePicker().pickImage(
        source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery,
        imageQuality: 85,
        maxWidth: 1024,
      );
      if (picked == null || !mounted) return;
      path = picked.path;
    }

    setState(() => _saving = true);
    final failure = await widget.children.setPhoto(widget.child.id, path);
    if (!mounted) return;
    setState(() => _saving = false);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            failure ??
                (path == null
                    ? 'Photo removed.'
                    : 'Photo saved. The school sees it too.'),
          ),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      button: true,
      label: 'Change ${widget.child.firstName}’s photo',
      child: GestureDetector(
        onTap: _saving ? null : _change,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            InitialsAvatar(
              name: widget.child.fullName,
              radius: 30,
              photoPath: widget.child.photoPath,
            ),
            if (_saving)
              const Positioned.fill(
                child: CircularProgressIndicator(strokeWidth: 3),
              ),
            Positioned(
              right: -4,
              bottom: -4,
              child: Container(
                padding: const EdgeInsets.all(5),
                decoration: BoxDecoration(
                  color: colors.primary,
                  shape: BoxShape.circle,
                  border: Border.all(color: colors.surface, width: 2),
                ),
                child: Icon(
                  Icons.photo_camera_rounded,
                  size: 15,
                  color: colors.onPrimary,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Fees on their own page, reached from Profile.
/// Where a card on the home page, or a notification, can take a parent.
enum ParentPage {
  attendance,
  homework,
  fees,
  notices,
  reportCards,
  certificates,
}

/// Opens one of the parent's pages over the tabs.
///
/// Public so the home page's cards and a push notification open the same
/// screens: attendance and homework used to be tabs, and a notification set the
/// tab. They are pages now, reached the same way from either door.
void openParentPage(ParentPage page, {String? invoiceId}) {
  final child = Get.find<ChildController>();
  final selected = Get.find<ChildrenController>().selected;

  switch (page) {
    case ParentPage.attendance:
      Get.to<void>(() => AttendanceCalendarView(child: child));
    case ParentPage.homework:
      Get.to<void>(() => _HomeworkPage(child: child));
    case ParentPage.fees:
      if (selected != null) {
        unawaited(
          openFees(
            studentId: selected.id,
            childName: selected.firstName,
            invoiceId: invoiceId,
          ),
        );
      }
    case ParentPage.notices:
      Get.to<void>(() => AnnouncementsView(child: child));
    case ParentPage.reportCards:
      if (selected != null) _openReportCards(selected);
    case ParentPage.certificates:
      if (selected != null) _openCertificates(selected);
  }
}

void _openReportCards(Child selected) {
  Get.to<void>(
    () => const ReportCardsView(),
    binding: BindingsBuilder(() {
      Get.put<ReportCardsController>(
        ReportCardsController(
          studentId: selected.id,
          childName: selected.firstName,
        ),
      );
    }),
  );
}

void _openCertificates(Child selected) {
  Get.to<void>(
    () => const CertificatesView(),
    binding: BindingsBuilder(() {
      Get.put<CertificatesController>(
        CertificatesController(
          studentId: selected.id,
          childName: selected.firstName,
        ),
      );
    }),
  );
}

class _HomeworkPage extends StatelessWidget {
  const _HomeworkPage({required this.child});

  final ChildController child;

  @override
  Widget build(BuildContext context) {
    // On the sky, like Announcements and Attendance beside it on Home.
    return KidSkyPage(
      title: 'Homework',
      subtitle: 'Work from the class, and when it is due.',
      badge: 'assets/announcements_settings_ui/book.svg',
      badgeColour: AppTheme.apricot,
      child: Obx(() {
        // Read here so the list follows the homework as it loads.
        child.homework.length;
        return RefreshIndicator(
          onRefresh: child.load,
          child: _HomeworkTab(child: child),
        );
      }),
    );
  }
}

/// How the child is getting on.
///
/// Skills first — what they can do — then the films they have watched, which is
/// the one number a four-year-old is proud of.
class _ProgressTab extends StatelessWidget {
  const _ProgressTab({
    required this.child,
    required this.children,
    this.switcher,
  });

  final ChildController child;
  final ChildrenController children;

  /// Which child, for a family with more than one.
  final Widget? switcher;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final selected = children.selected;

    return Obx(() {
      final skills = child.skills.toList();

      // The same violet header as Home and My Books: the three tabs a family
      // moves between read as one app.
      return Column(
        children: [
          _TabHeader(
            title: 'Progress',
            subtitle: selected == null
                ? 'How your child is getting on'
                : 'How ${selected.firstName} is getting on',
            art: 'assets/images/bottom_nav/progress.png',
            switcher: switcher,
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                if (selected != null) ...[
                  // What the school says, before what the app has counted.
                  _ActionTile(
                    icon: Icons.assignment_rounded,
                    tone: AppTheme.sky,
                    toneSoft: AppTheme.skySoft,
                    title: 'Report cards',
                    subtitle:
                        '${selected.firstName}’s report from the school, each term',
                    onTap: () => openParentPage(ParentPage.reportCards),
                  ),
                  const SizedBox(height: 14),
                  FilmsWatchedCard(
                    key: ValueKey(selected.id),
                    studentId: selected.id,
                    childName: selected.firstName,
                  ),
                ],
                const SizedBox(height: 18),
                Text('SKILLS', style: theme.textTheme.labelSmall),
                const SizedBox(height: 6),
                if (skills.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 24),
                    child: Text(
                      'Nothing yet. Skills fill in as '
                      '${selected?.firstName ?? 'your child'} plays.',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  )
                else
                  Card(
                    margin: EdgeInsets.zero,
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                      child: Column(
                        children: [
                          for (final skill in skills) _SkillRow(skill: skill),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      );
    });
  }
}

class _ChildSwitcher extends StatelessWidget {
  const _ChildSwitcher({required this.children});

  final ChildrenController children;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 92,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        itemCount: children.children.length,
        separatorBuilder: (_, _) => const SizedBox(width: 12),
        itemBuilder: (context, index) {
          final child = children.children[index];
          final selected = child.id == children.selectedId.value;

          return GestureDetector(
            onTap: () => children.select(child.id),
            child: Column(
              children: [
                Container(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: selected
                          ? Theme.of(context).colorScheme.primary
                          : Colors.transparent,
                      width: 2.5,
                    ),
                  ),
                  padding: const EdgeInsets.all(2),
                  child: InitialsAvatar(
                    name: child.fullName,
                    radius: 22,
                    photoPath: child.photoPath,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  child.firstName,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _ActionTile extends StatelessWidget {
  const _ActionTile({
    required this.icon,
    required this.tone,
    required this.toneSoft,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final Color tone;
  final Color toneSoft;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDark = theme.brightness == Brightness.dark;

    return Material(
      color: colors.surface,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: colors.outlineVariant),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: isDark ? tone.withValues(alpha: 0.18) : toneSoft,
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(icon, size: 20, color: tone),
              ),
              const SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: theme.textTheme.titleSmall),
                    const SizedBox(height: 1),
                    Text(
                      subtitle,
                      style: theme.textTheme.bodySmall,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: colors.outline),
            ],
          ),
        ),
      ),
    );
  }
}

class _SkillRow extends StatelessWidget {
  const _SkillRow({required this.skill});

  final SkillProgress skill;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final started = skill.attemptsCount > 0;
    final color = !started
        ? theme.colorScheme.outlineVariant
        : skill.masteryPercent >= 80
        ? AppTheme.leaf
        : skill.masteryPercent >= 50
        ? AppTheme.apricot
        : AppTheme.coral;

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(skill.skillName, style: theme.textTheme.bodyMedium),
              ),
              Text(
                started ? '${skill.masteryPercent}%' : '—',
                style: TextStyle(
                  color: started ? color : theme.colorScheme.outline,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: started ? skill.masteryPercent / 100 : 0,
              minHeight: 6,
              valueColor: AlwaysStoppedAnimation<Color>(color),
            ),
          ),
          const SizedBox(height: 5),
          // The percentage never travels without its working.
          Text(skill.basis, style: theme.textTheme.bodySmall),
        ],
      ),
    );
  }
}

/// The parent's list of work, in the shape Google Classroom taught everyone:
/// filter first, then work grouped by when it is due, each row saying who set
/// it and for which subject. Tapping a row opens it — nothing is acted on from
/// the list, which is what made the old cards so tall.
class _HomeworkTab extends StatefulWidget {
  const _HomeworkTab({required this.child});

  final ChildController child;

  @override
  State<_HomeworkTab> createState() => _HomeworkTabState();
}

enum _Filter { todo, sent, done }

class _HomeworkTabState extends State<_HomeworkTab> {
  _Filter _filter = _Filter.todo;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final child = widget.child;

    if (child.homework.isEmpty) {
      return const KidMessage(
        icon: Icons.menu_book_rounded,
        colour: AppTheme.apricot,
        title: 'No homework yet',
        text: 'Work the class sets appears here, with when it is due.',
      );
    }

    final todo = child.homework.where((h) => h.isOutstanding).toList();
    final sent = child.homework.where((h) => h.isWaiting).toList();
    final done = child.homework.where((h) => h.isJudged).toList();
    // Work with nothing to send back still has to live somewhere, or a parent
    // reading the list would never see it at all.
    final toRead = child.homework
        .where((h) => !h.allowsSubmission && !h.isJudged && !h.isWaiting)
        .toList();

    final showing = switch (_filter) {
      _Filter.todo => [...todo, ...toRead],
      _Filter.sent => sent,
      _Filter.done => done,
    };

    final palette = KidSkyPalette.of(context);

    return ListView(
      // Room at the bottom so the last card scrolls clear of the grass.
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 120),
      children: [
        Row(
          children: [
            _FilterChip(
              label: 'To do',
              count: todo.length + toRead.length,
              selected: _filter == _Filter.todo,
              onTap: () => setState(() => _filter = _Filter.todo),
            ),
            const SizedBox(width: 8),
            _FilterChip(
              label: 'Sent in',
              count: sent.length,
              selected: _filter == _Filter.sent,
              onTap: () => setState(() => _filter = _Filter.sent),
            ),
            const SizedBox(width: 8),
            _FilterChip(
              label: 'Done',
              count: done.length,
              selected: _filter == _Filter.done,
              onTap: () => setState(() => _filter = _Filter.done),
            ),
          ],
        ),
        const SizedBox(height: 16),

        if (showing.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 60),
            child: Center(
              child: Text(
                switch (_filter) {
                  _Filter.todo => 'Nothing to do. All caught up.',
                  _Filter.sent => 'Nothing waiting with the teacher.',
                  _Filter.done => 'Nothing marked yet.',
                },
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: palette.quiet,
                ),
              ),
            ),
          )
        else
          ..._grouped(showing).entries.expand(
            (group) => [
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 6, 4, 8),
                child: Text(
                  group.key,
                  style: theme.textTheme.labelSmall?.copyWith(
                    letterSpacing: 0.8,
                    color: group.key == 'OVERDUE'
                        ? AppTheme.coral
                        : palette.quiet,
                  ),
                ),
              ),
              ...group.value.map(
                (item) => _HomeworkRow(child: child, item: item),
              ),
              const SizedBox(height: 6),
            ],
          ),
      ],
    );
  }

  /// Overdue first, then by how soon it is due.
  ///
  /// A flat list sorted by date buries the one thing that is actually late
  /// among ten that are not, which is how homework gets missed.
  Map<String, List<HomeworkItem>> _grouped(List<HomeworkItem> items) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final groups = <String, List<HomeworkItem>>{};

    final sorted = [...items]
      ..sort((a, b) => (a.due ?? today).compareTo(b.due ?? today));

    for (final item in sorted) {
      final due = item.due;
      final label = switch (due) {
        null => 'NO DATE',
        _ when item.isOverdue => 'OVERDUE',
        _ when due == today => 'DUE TODAY',
        _ when due.difference(today).inDays <= 7 => 'THIS WEEK',
        _ => 'LATER',
      };
      groups.putIfAbsent(label, () => []).add(item);
    }

    // A fixed order, so the list does not reshuffle itself as dates pass.
    const order = ['OVERDUE', 'DUE TODAY', 'THIS WEEK', 'LATER', 'NO DATE'];
    return {
      for (final key in order)
        if (groups.containsKey(key)) key: groups[key]!,
    };
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({
    required this.label,
    required this.count,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final int count;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final palette = KidSkyPalette.of(context);

    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? colors.primary : palette.card,
          borderRadius: BorderRadius.circular(999),
          border: selected ? null : Border.all(color: palette.line),
        ),
        child: Text(
          count == 0 ? label : '$label · $count',
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: selected ? colors.onPrimary : palette.quiet,
          ),
        ),
      ),
    );
  }
}

/// One line of work: what it is, who set it, when it is due.
class _HomeworkRow extends StatelessWidget {
  const _HomeworkRow({required this.child, required this.item});

  final ChildController child;
  final HomeworkItem item;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final tone = statusColours(item, colors);
    final palette = KidSkyPalette.of(context);

    final line = [
      if (item.subject != null) item.subject!,
      if (item.setBy.isNotEmpty) item.setBy,
    ].join(' · ');

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => HomeworkDetailPage(child: child, id: item.id),
          ),
        ),
        child: Container(
          padding: const EdgeInsets.all(14),
          // A card on the sky, as Announcements draws its own.
          decoration: BoxDecoration(
            color: palette.card,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: palette.line),
          ),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: tone.bg,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  item.isJudged
                      ? Icons.assignment_turned_in_outlined
                      : Icons.assignment_outlined,
                  size: 20,
                  color: tone.fg,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: palette.ink,
                      ),
                    ),
                    if (line.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        line,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: palette.quiet,
                        ),
                      ),
                    ],
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Text(
                          'Due ${_day(item.dueDate)}',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: item.isOverdue
                                ? AppTheme.coral
                                : colors.outline,
                            fontWeight: item.isOverdue ? FontWeight.w600 : null,
                          ),
                        ),
                        if (item.attachments.isNotEmpty) ...[
                          const SizedBox(width: 8),
                          Icon(
                            Icons.attach_file_rounded,
                            size: 13,
                            color: colors.outline,
                          ),
                        ],
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: tone.bg,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            item.statusLabel,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: tone.fg,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: colors.outline),
            ],
          ),
        ),
      ),
    );
  }
}

/// A tab's own header, as Home and My Books draw theirs: violet, rounded at
/// the foot, its picture, its name and a line under it, and the bell.
class _TabHeader extends StatelessWidget {
  const _TabHeader({
    required this.title,
    required this.subtitle,
    required this.art,
    this.switcher,
  });

  final String title;
  final String subtitle;

  /// A picture from the app's own set, as on the bottom bar.
  final String art;
  final Widget? switcher;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final top = MediaQuery.paddingOf(context).top;

    return Container(
      padding: EdgeInsets.fromLTRB(16, top + 14, 8, 20),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: KidPalette.header,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(30)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Image.asset(
                art,
                width: 48,
                height: 48,
                excludeFromSemantics: true,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Semantics(
                      header: true,
                      child: Text(
                        title,
                        style: theme.textTheme.headlineSmall?.copyWith(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: Colors.white.withValues(alpha: 0.9),
                      ),
                    ),
                  ],
                ),
              ),
              IconTheme(
                data: const IconThemeData(color: Colors.white),
                child: InboxButton(
                  onOpen: () => Get.toNamed<void>(AppRoutes.inbox),
                ),
              ),
            ],
          ),
          if (switcher != null) ...[const SizedBox(height: 12), switcher!],
        ],
      ),
    );
  }
}
