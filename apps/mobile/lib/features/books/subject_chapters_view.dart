import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/theme/play_palette.dart';
import '../../core/widgets/art.dart';
import '../../core/widgets/async_view.dart';
import '../../core/widgets/authed_image.dart';
import '../../core/widgets/kid_sky.dart';
import '../../core/widgets/kid_ui.dart';
import '../../core/widgets/squish.dart';
import '../animation/film_chapter_view.dart';
import '../animation/film_controllers.dart';
import '../animation/film_widgets.dart';

/// A book, opened from My Books: its chapters as a path, in running order.
///
/// A header in the book's own colour with its cover and how far the child has
/// got, then the chapters one after another along a dotted line — each saying
/// what it holds and what to do next: Start, Continue, or Done. A chapter
/// opens onto its video, pages and activities together.
class SubjectChaptersView extends GetView<FilmVideosController> {
  const SubjectChaptersView({super.key});

  bool _isEmpty(FilmChapter chapter) =>
      !chapter.hasFilm &&
      !chapter.hasPdf &&
      controller.activitiesKnown &&
      controller.activitiesOf(chapter.id).isEmpty;

  void _open(FilmChapter chapter) {
    if (_isEmpty(chapter)) {
      Get
        ..closeAllSnackbars()
        ..snackbar(
          chapter.name,
          'Nothing in this chapter yet. It will appear here soon.',
          snackPosition: SnackPosition.BOTTOM,
          margin: const EdgeInsets.all(16),
        );
      return;
    }
    Get.to<void>(
      () => FilmChapterView(videos: controller, chapterId: chapter.id),
      preventDuplicates: true,
    );
  }

  /// Where a chapter stands for this child.
  _Step _stepOf(FilmChapter chapter) {
    if (_isEmpty(chapter)) return _Step.soon;
    if (controller.isComplete(chapter)) return _Step.done;
    if (chapter.isWatched || controller.doneIn(chapter.id) > 0) {
      return _Step.started;
    }
    return _Step.start;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      body: Obx(() {
        final books = controller.books.toList();
        // Read here so the path ticks as activities come in and get done.
        final activities = controller.activities;
        final all = controller.allChapters;
        final finished = all.where((c) => _stepOf(c) == _Step.done).length;
        final cover = books
            .map((book) => book.coverPath)
            .whereType<String>()
            .firstOrNull;

        return Column(
          children: [
            _Header(
              title: controller.subjectName,
              subtitle: all.isEmpty
                  ? null
                  : '${all.length == 1 ? '1 chapter' : '${all.length} chapters'}'
                        ' · $finished done',
              cover: cover,
              art: controller.art,
            ),
            Expanded(
              child: AsyncView(
                isLoading: controller.isLoading.value,
                error: controller.error.value,
                isEmpty: books.isEmpty,
                onRetry: controller.load,
                emptyTitle: 'No chapters yet',
                emptyMessage: 'This book’s chapters will appear here.',
                builder: (context) {
                  // Several books filed together read book by book.
                  final headed = books.length > 1;
                  return RefreshIndicator(
                    onRefresh: controller.load,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 18, 16, 32),
                      children: [
                        for (final book in books) ...[
                          if (headed)
                            Padding(
                              padding: const EdgeInsets.fromLTRB(4, 4, 4, 12),
                              child: Text(
                                book.name,
                                style: theme.textTheme.titleSmall?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  color: theme.colorScheme.outline,
                                ),
                              ),
                            ),
                          for (final (index, chapter) in book.chapters.indexed)
                            _PathStop(
                              chapter: chapter,
                              number: chapter.number ?? index + 1,
                              step: _stepOf(chapter),
                              activities: activities[chapter.id]?.length ?? 0,
                              done: controller.doneIn(chapter.id),
                              last: index == book.chapters.length - 1,
                              onTap: () => _open(chapter),
                            ),
                          if (headed) const SizedBox(height: 16),
                        ],
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        );
      }),
    );
  }
}

enum _Step { start, started, done, soon }

/// The book's band: back, its cover, its name and how far the child has got.
class _Header extends StatelessWidget {
  const _Header({
    required this.title,
    required this.subtitle,
    required this.cover,
    required this.art,
  });

  final String title;
  final String? subtitle;
  final String? cover;

  /// The subject's picture, for a book with no cover of its own.
  final String art;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final top = MediaQuery.paddingOf(context).top;
    final tone = toneFor(title);
    final coverPath = cover;

    return Container(
      padding: EdgeInsets.fromLTRB(8, top + 8, 16, 20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [tone.ink, tone.deep],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(30)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconButton(
            tooltip: 'Back',
            onPressed: () => Get.back<void>(),
            icon: const Icon(Icons.arrow_back_rounded, color: Colors.white),
          ),
          const SizedBox(width: 4),
          // The cover, whole, as the child knows it from the bag.
          Container(
            width: 72,
            height: 96,
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(11),
              child: coverPath != null
                  ? AuthedImage(path: coverPath, fit: BoxFit.contain)
                  : ColoredBox(
                      color: tone.wash,
                      child: Center(child: ArtIcon(art, size: 52)),
                    ),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.headlineSmall?.copyWith(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      height: 1.1,
                    ),
                  ),
                  if (subtitle != null) ...[
                    const SizedBox(height: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.22),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        subtitle!,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One stop on the path: the numbered circle on the dotted line, and the
/// chapter's card beside it.
class _PathStop extends StatelessWidget {
  const _PathStop({
    required this.chapter,
    required this.number,
    required this.step,
    required this.activities,
    required this.done,
    required this.last,
    required this.onTap,
  });

  final FilmChapter chapter;
  final int number;
  final _Step step;
  final int activities;
  final int done;

  /// The last stop: no line runs on below it.
  final bool last;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    // The card and its words follow the theme: a white card with the theme's
    // near-white ink on it was unreadable at night.
    final palette = KidSkyPalette.of(context);
    final tone = toneFor(chapter.name);
    final soon = step == _Step.soon;
    final finished = step == _Step.done;

    final (status, statusColour) = switch (step) {
      _Step.done => ('Done', FilmColors.mint),
      _Step.started => ('Continue', FilmColors.sun),
      _Step.start => ('Start', FilmColors.violet),
      _Step.soon => (null, colors.outline),
    };

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // The rail: the stop's circle, and the dotted line on to the next.
          SizedBox(
            width: 44,
            child: Column(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  margin: const EdgeInsets.only(top: 18),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: finished
                        ? FilmColors.mint
                        : soon
                        ? colors.surfaceContainerHighest
                        : palette.card,
                    border: Border.all(
                      color: finished
                          ? FilmColors.mint
                          : soon
                          ? colors.outlineVariant
                          : tone.inkIn(palette),
                      width: 3,
                    ),
                  ),
                  alignment: Alignment.center,
                  child: finished
                      ? const Icon(
                          Icons.check_rounded,
                          color: Colors.white,
                          size: 24,
                        )
                      : Text(
                          '$number',
                          style: TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 16,
                            color: soon ? colors.outline : tone.deepIn(palette),
                          ),
                        ),
                ),
                if (!last)
                  Expanded(
                    child: CustomPaint(
                      size: const Size(4, double.infinity),
                      painter: _Dots(
                        finished ? FilmColors.mint : colors.outlineVariant,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: Opacity(
                opacity: soon ? 0.6 : 1,
                child: Squish(
                  onTap: onTap,
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: palette.card,
                      borderRadius: BorderRadius.circular(22),
                      border: Border.all(
                        color: finished
                            ? FilmColors.mint.withValues(alpha: 0.6)
                            : tone.washIn(palette),
                        width: 2,
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: tone.deep.withValues(alpha: 0.08),
                          blurRadius: 10,
                          offset: const Offset(0, 4),
                        ),
                      ],
                    ),
                    child: Row(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(14),
                          child: SizedBox(
                            width: 56,
                            height: 56,
                            child: chapter.coverPath != null
                                ? AuthedImage(path: chapter.coverPath!)
                                : ColoredBox(
                                    color: tone.washIn(palette),
                                    child: Icon(
                                      Icons.auto_stories_rounded,
                                      color: tone.inkIn(palette),
                                      size: 30,
                                    ),
                                  ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Chapter $number',
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: tone.deepIn(palette),
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                chapter.name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  height: 1.15,
                                  color: palette.dark ? palette.ink : null,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                children: [
                                  if (chapter.hasFilm)
                                    FilmTag(
                                      chapter.isWatched
                                          ? 'Video watched'
                                          : 'Video',
                                      color: chapter.isWatched
                                          ? FilmColors.mint
                                          : FilmColors.sky,
                                    ),
                                  if (chapter.hasPdf)
                                    const FilmTag(
                                      'Pages',
                                      color: FilmColors.sun,
                                    ),
                                  if (activities > 0 && done < activities)
                                    FilmTag(
                                      '$done/$activities activities',
                                      color: FilmColors.violet,
                                    ),
                                  if (soon)
                                    FilmTag(
                                      'Coming soon',
                                      color: colors.outline,
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                        if (status != null) ...[
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 8,
                            ),
                            decoration: BoxDecoration(
                              color: statusColour,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            child: Text(
                              status,
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w800,
                                fontSize: 13,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The dotted line between two stops.
class _Dots extends CustomPainter {
  _Dots(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = color;
    final x = size.width / 2;
    for (var y = 6.0; y < size.height - 2; y += 10) {
      canvas.drawCircle(Offset(x, y), 2.2, paint);
    }
  }

  @override
  bool shouldRepaint(_Dots old) => old.color != color;
}
