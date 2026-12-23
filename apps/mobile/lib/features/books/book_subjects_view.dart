import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/assets/app_assets.dart';
import '../../core/routes/app_pages.dart';
import '../../core/theme/play_palette.dart';
import '../../core/widgets/art.dart';
import '../../core/widgets/async_view.dart';
import '../../core/widgets/authed_image.dart';
import '../../core/widgets/kid_sky.dart';
import '../../core/widgets/kid_ui.dart';
import '../../core/widgets/squish.dart';
import '../animation/film_widgets.dart';
import 'books_controllers.dart';

/// My Books: the parent app's Learning tab — the child's books, each shown as
/// its cover, under the same violet header as Home.
///
/// Each tile is a book as the child knows it ("the Literacy book"); behind it
/// the school's catalogue may file several books together, which the next
/// screen lays out as one path of chapters.
///
/// The controller is created here rather than by a route binding, because a tab
/// is not navigated to — and it is replaced when the chosen child changes, so
/// two children never share one list.
class BookSubjectsEmbedded extends StatefulWidget {
  const BookSubjectsEmbedded({
    super.key,
    required this.studentId,
    required this.childName,
    this.switcher,
    this.bell,
  });

  final String studentId;
  final String childName;

  /// The row of faces, for a family with more than one child here.
  final Widget? switcher;

  /// The inbox bell, drawn white on the header. Absent in tests.
  final Widget? bell;

  @override
  State<BookSubjectsEmbedded> createState() => _BookSubjectsEmbeddedState();
}

class _BookSubjectsEmbeddedState extends State<BookSubjectsEmbedded> {
  late final String _tag = 'book-subjects-${widget.studentId}';

  @override
  void initState() {
    super.initState();
    Get.put<SubjectsController>(
      SubjectsController(
        studentId: widget.studentId,
        childName: widget.childName,
      ),
      tag: _tag,
    );
  }

  @override
  void dispose() {
    Get.delete<SubjectsController>(tag: _tag);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = Get.find<SubjectsController>(tag: _tag);

    return Column(
      children: [
        _Header(
          childName: widget.childName,
          bell: widget.bell,
          switcher: widget.switcher,
        ),
        Expanded(child: _shelf(controller)),
      ],
    );
  }

  Widget _shelf(SubjectsController controller) {
    return Obx(
      () => AsyncView(
        isLoading: controller.isLoading.value,
        error: controller.error.value,
        isEmpty: controller.subjects.isEmpty,
        onRetry: controller.load,
        emptyTitle: 'No books yet',
        emptyMessage:
            'Your school’s books will appear here once they are switched on.',
        builder: (context) => RefreshIndicator(
          onRefresh: controller.load,
          child: CustomScrollView(
            slivers: [
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 18, 16, 28),
                sliver: SliverGrid.builder(
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    mainAxisSpacing: 14,
                    crossAxisSpacing: 14,
                  ),
                  itemCount: controller.subjects.length,
                  itemBuilder: (context, index) => _SubjectCard(
                    subject: controller.subjects[index],
                    studentId: controller.studentId,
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

/// A book, as its cover and nothing else: the publisher draws the name on it.
class _SubjectCard extends StatelessWidget {
  const _SubjectCard({required this.subject, required this.studentId});

  final ShelfSubject subject;
  final String? studentId;

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    final tone = toneFor(subject.name);
    final picture = subject.picturePath;
    final noCover = _NoCover(subject: subject, tone: tone);

    return Semantics(
      button: true,
      label: subject.name,
      child: Squish(
        onTap: () => Get.toNamed<void>(
          AppRoutes.subjectChapters,
          arguments: {
            'studentId': studentId,
            'subjectId': subject.id,
            'subjectName': subject.name,
            'art': subject.art,
          },
        ),
        child: Container(
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            color: palette.card,
            borderRadius: BorderRadius.circular(24),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.12),
                blurRadius: 14,
                offset: const Offset(0, 6),
              ),
            ],
          ),
          child: ExcludeSemantics(
            child: picture != null
                // Whole, never cropped: a square cover fills the card, and a
                // tall one stands in the middle of it.
                ? AuthedImage(
                    path: picture,
                    fit: BoxFit.contain,
                    fallback: noCover,
                  )
                : noCover,
          ),
        ),
      ),
    );
  }
}

/// When there is no cover to show: the subject's icon, and its name, which nothing
/// else would say.
class _NoCover extends StatelessWidget {
  const _NoCover({required this.subject, required this.tone});

  final ShelfSubject subject;
  final PlayTone tone;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          SubjectBadge(
            icon: subject.icon,
            name: subject.name,
            tone: tone,
            size: 72,
          ),
          const SizedBox(height: 10),
          Flexible(
            child: Text(
              subject.name,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w800,
                color: tone.deepIn(KidSkyPalette.of(context)),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The violet band at the top, as on Home: what this is, for whom, and the
/// bell.
class _Header extends StatelessWidget {
  const _Header({required this.childName, this.bell, this.switcher});

  final String childName;
  final Widget? bell;
  final Widget? switcher;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final top = MediaQuery.paddingOf(context).top;
    final bellWidget = bell;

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
              const ArtIcon(AppIcons.subjects, size: 48),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'My Books',
                      style: theme.textTheme.headlineSmall?.copyWith(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    Text(
                      'Pick a book to start, $childName',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: Colors.white.withValues(alpha: 0.9),
                      ),
                    ),
                  ],
                ),
              ),
              if (bellWidget != null)
                IconTheme(
                  data: const IconThemeData(color: Colors.white),
                  child: bellWidget,
                ),
            ],
          ),
          if (switcher != null) ...[const SizedBox(height: 12), switcher!],
        ],
      ),
    );
  }
}
