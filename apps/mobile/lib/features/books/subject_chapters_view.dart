import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/theme/play_palette.dart';
import '../../core/widgets/art.dart';
import '../../core/widgets/async_view.dart';
import '../../core/widgets/authed_image.dart';
import '../../core/widgets/squish.dart';
import '../animation/film_chapter_view.dart';
import '../animation/film_controllers.dart';

/// A book, opened from My Books: its chapters, one bar each, in running order.
///
/// A header in the book's own colour with its cover and how far the child has
/// got, then the chapters — each its picture, its number and name, what it
/// holds, and a tick that turns green once it is done. A chapter opens onto
/// its video, pages and activities together.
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
        // Read here so the list ticks as activities come in and get done.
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
                            _ChapterBar(
                              chapter: chapter,
                              number: chapter.number ?? index + 1,
                              step: _stepOf(chapter),
                              activities: activities[chapter.id]?.length ?? 0,
                              done: controller.doneIn(chapter.id),
                              bookCover: book.coverPath ?? cover,
                              tone: toneFor(controller.subjectName),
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
          // The cover, whole and at its own shape: no frame around it.
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 88, maxHeight: 104),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: coverPath != null
                  ? AuthedImage(
                      path: coverPath,
                      fit: BoxFit.contain,
                      fallback: ArtIcon(art, size: 72),
                    )
                  : ArtIcon(art, size: 72),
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

/// One chapter: its picture, its number and name, what is in it, and a tick
/// that turns green when it is done.
class _ChapterBar extends StatelessWidget {
  const _ChapterBar({
    required this.chapter,
    required this.number,
    required this.step,
    required this.activities,
    required this.done,
    required this.bookCover,
    required this.tone,
    required this.onTap,
  });

  final FilmChapter chapter;
  final int number;
  final _Step step;
  final int activities;
  final int done;

  /// Worn by a chapter with no picture and no video of its own.
  final String? bookCover;

  /// The book's colour, the same as the header's.
  final PlayTone tone;
  final VoidCallback onTap;

  /// What is in it — or, once begun, how many activities are done.
  String get _holds {
    final started = done > 0 && done < activities;
    return [
      if (chapter.hasFilm) 'Video',
      if (chapter.hasPdf) 'Pages',
      if (started)
        '$done of $activities activities done'
      else if (activities > 0)
        activities == 1 ? '1 activity' : '$activities activities',
    ].join('  |  ');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final finished = step == _Step.done;
    final soon = step == _Step.soon;
    final holds = _holds;
    final title = theme.textTheme.titleMedium?.copyWith(
      color: Colors.white,
      fontWeight: FontWeight.w800,
      height: 1.2,
    );

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Semantics(
        button: true,
        label:
            'Chapter $number, ${chapter.name}'
            '${holds.isEmpty ? '' : ', $holds'}'
            '${soon
                ? ''
                : finished
                ? ', done'
                : ', not finished'}',
        excludeSemantics: true,
        onTap: onTap,
        child: Opacity(
          opacity: soon ? 0.6 : 1,
          child: Squish(
            onTap: onTap,
            child: Container(
              padding: const EdgeInsets.fromLTRB(8, 8, 14, 8),
              decoration: BoxDecoration(
                gradient: LinearGradient(colors: [tone.ink, tone.deep]),
                borderRadius: BorderRadius.circular(18),
                boxShadow: [
                  BoxShadow(
                    color: tone.deep.withValues(alpha: 0.22),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: SizedBox(
                      width: 84,
                      height: 68,
                      child: _ChapterPicture(
                        chapter: chapter,
                        bookCover: bookCover,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('$number.', style: title),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                chapter.name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: title,
                              ),
                            ),
                          ],
                        ),
                        if (holds.isNotEmpty) ...[
                          const SizedBox(height: 4),
                          Text(
                            holds,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: Colors.white,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  if (!soon) ...[
                    const SizedBox(width: 10),
                    Container(
                      width: 30,
                      height: 30,
                      decoration: const BoxDecoration(
                        color: Colors.white,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        Icons.check_rounded,
                        size: 22,
                        color: finished
                            ? const Color(0xFF1E7B34)
                            : const Color(0xFFC9CDD3),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The chapter's own picture; without one, its video's still, then the book's
/// cover — so a child always has something to know it by.
class _ChapterPicture extends StatelessWidget {
  const _ChapterPicture({required this.chapter, required this.bookCover});

  final FilmChapter chapter;
  final String? bookCover;

  @override
  Widget build(BuildContext context) {
    final own = chapter.coverPath;
    final video = chapter.film2d;
    final book = bookCover;

    Widget picture = ColoredBox(
      color: Colors.white.withValues(alpha: 0.2),
      child: const Center(
        child: Icon(Icons.auto_stories_rounded, color: Colors.white, size: 32),
      ),
    );
    if (book != null) picture = AuthedImage(path: book, fallback: picture);
    if (video != null) {
      final behind = picture;
      // YouTube's own still, as the gallery shows its videos.
      picture = Image.network(
        'https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg',
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => behind,
      );
    }
    if (own != null) picture = AuthedImage(path: own, fallback: picture);
    return picture;
  }
}
