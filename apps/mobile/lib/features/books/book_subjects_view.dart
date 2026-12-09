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

/// My Books: the parent app's Learning tab — the child's books, each with its
/// cover and how far they have got, under the same violet header as Home.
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
                    // Tall enough for a book cover (about 3:4) above the
                    // name and progress, so the cover shows whole.
                    childAspectRatio: 0.56,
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

class _SubjectCard extends StatelessWidget {
  const _SubjectCard({required this.subject, required this.studentId});

  final ShelfSubject subject;
  final String? studentId;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // A white card by day; the theme's own card at night, with the tone's
    // words lifted so they read on it.
    final palette = KidSkyPalette.of(context);
    final tone = toneFor(subject.name);

    return Squish(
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
          border: Border.all(color: tone.washIn(palette), width: 2),
          boxShadow: [
            BoxShadow(
              color: tone.deep.withValues(alpha: 0.12),
              blurRadius: 14,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // The publisher's picture across the top, as a book wears its
            // cover; until there is one, the subject's icon. Shown whole:
            // filling the box cut the top and bottom off a tall cover.
            Expanded(
              child: subject.picturePath != null
                  ? ColoredBox(
                      color: tone.washIn(palette),
                      child: Padding(
                        padding: const EdgeInsets.all(8),
                        child: AuthedImage(
                          path: subject.picturePath!,
                          fit: BoxFit.contain,
                        ),
                      ),
                    )
                  : Center(
                      child: SubjectBadge(
                        icon: subject.icon,
                        name: subject.name,
                        tone: tone,
                        size: 76,
                      ),
                    ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    subject.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w800,
                      color: tone.deepIn(palette),
                    ),
                  ),
                  Text(
                    subject.chapterCount == 1
                        ? '1 chapter'
                        : '${subject.chapterCount} chapters',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: tone.deepIn(palette),
                    ),
                  ),
                  // How far through its videos: the part a child does alone.
                  if (subject.filmCount > 0) ...[
                    const SizedBox(height: 8),
                    FilmProgressBar(
                      done: subject.filmsWatched,
                      total: subject.filmCount,
                      color: FilmColors.mint,
                      track: tone.washIn(palette),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${subject.filmsWatched} of ${subject.filmCount} videos watched',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: theme.colorScheme.outline,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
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
