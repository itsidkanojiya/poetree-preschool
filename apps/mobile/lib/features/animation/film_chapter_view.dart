import 'dart:async';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/assets/app_assets.dart';
import '../../core/routes/app_pages.dart';
import '../../core/theme/kid_icons.dart';
import '../../core/theme/play_palette.dart';
import '../../core/widgets/art.dart';
import '../../core/widgets/authed_image.dart';
import '../../core/widgets/kid_sky.dart';
import '../../core/widgets/kid_ui.dart';
import '../activities/activity_models.dart';
import '../activities/activity_places.dart';
import '../books/book_reader_view.dart';
import 'film_controllers.dart';
import 'film_player_view.dart';
import 'film_widgets.dart';

/// One chapter, with everything in it on one screen: its video, its pages
/// to read, and its activities.
///
/// A chapter with a video opens on it: the video across the top starts at
/// once, and the pages and activities sit right under it — nothing waits for
/// the video and nothing hides behind it ([FilmPlayerView.chapterPage]). A
/// chapter without one opens on its picture, then the same pages and
/// activities. Each activity shows whether it is done, part-way (and where),
/// or still to do; the chapter is finished when the video has been watched
/// and every activity is done.
class FilmChapterView extends StatelessWidget {
  const FilmChapterView({
    required this.videos,
    required this.chapterId,
    super.key,
  });

  final FilmVideosController videos;
  final String chapterId;

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      final chapter = videos.chapterById(chapterId);
      if (chapter == null) {
        return Scaffold(
          appBar: AppBar(),
          body: const Center(child: Text('This chapter is no longer here.')),
        );
      }

      if (chapter.hasFilm) {
        return FilmPlayerView(
          // The same player for the life of the page: the video is never
          // reloaded because something else on the page changed.
          key: ValueKey('chapter-film-${chapter.id}'),
          videos: videos,
          playlist: [chapter],
          startIndex: 0,
          chapterPage: true,
        );
      }

      return Scaffold(
        appBar: AppBar(
          title: Text(
            videos.subjectName,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        body: RefreshIndicator(
          onRefresh: videos.loadActivities,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
            children: [
              _ChapterHeader(
                chapter: chapter,
                art: videos.art,
                done: videos.doneIn(chapter.id),
                total: videos.activitiesOf(chapter.id).length,
              ),
              const SizedBox(height: 16),
              ChapterExtras(videos: videos, chapter: chapter),
            ],
          ),
        ),
      );
    });
  }
}

/// Everything in a chapter besides its video: a button for its pages, and its
/// activities, each with a button to start it — under the video on a chapter that has one,
/// under the chapter's picture on one that has not.
class ChapterExtras extends StatelessWidget {
  const ChapterExtras({required this.videos, required this.chapter, super.key});

  final FilmVideosController videos;
  final FilmChapter chapter;

  /// The chapter's pages, as printed.
  void _read() => Get.to<void>(
    () => BookReaderView(
      id: chapter.id,
      title: chapter.name,
      pdf: chapter.pdf!,
      art: videos.art,
    ),
  );

  Future<void> _open(ActivityDefinition activity) async {
    await Get.toNamed<void>(
      AppRoutes.activityPlay,
      arguments: {
        'activity': activity,
        'studentId': videos.studentId,
        'startAt': videos.places[activity.id],
        'onDone': () => videos.markActivityDone(activity.id),
      },
    );
    // Where they left off, and the school's own word on what is done.
    await videos.refreshPlaces();
    unawaited(videos.loadActivities());
  }

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      // The chapter as it is now: watched since the page opened, perhaps.
      final now = videos.chapterById(chapter.id) ?? chapter;
      final activities = videos.activitiesOf(now.id);
      final done = videos.doneIn(now.id);
      final loading = videos.activitiesLoading.value && activities.isEmpty;
      final problem = videos.activitiesError.value;

      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (now.hasPdf) ...[
            _BigButton(
              label: 'Open PDF',
              icon: Icons.picture_as_pdf_rounded,
              color: const Color(0xFF2B7FD6),
              onTap: _read,
            ),
            const SizedBox(height: 16),
          ],
          const SizedBox(height: 6),
          _SectionTitle(
            title: 'Activities',
            trailing: activities.isEmpty
                ? null
                : '$done of ${activities.length} done',
          ),
          const SizedBox(height: 10),
          if (loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 24),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (problem != null && activities.isEmpty)
            _Problem(message: problem, onRetry: videos.loadActivities)
          else if (activities.isEmpty)
            const _NoActivities()
          else
            for (final (index, activity) in activities.indexed) ...[
              _ActivityTile(
                number: index + 1,
                activity: activity,
                place: videos.places[activity.id],
                onTap: () => _open(activity),
              ),
              const SizedBox(height: 10),
            ],
        ],
      );
    });
  }
}

/// The chapter at the top: its picture, its name, and how far the child has
/// got through its activities.
class _ChapterHeader extends StatelessWidget {
  const _ChapterHeader({
    required this.chapter,
    required this.art,
    required this.done,
    required this.total,
  });

  final FilmChapter chapter;

  /// The subject's picture, for a chapter with none of its own.
  final String art;
  final int done;
  final int total;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final palette = KidSkyPalette.of(context);
    final tone = toneFor(chapter.name);
    final cover = chapter.coverPath;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tone.washIn(palette),
        borderRadius: BorderRadius.circular(28),
      ),
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(20),
            child: SizedBox(
              width: 88,
              height: 88,
              child: cover != null
                  ? AuthedImage(path: cover)
                  : ColoredBox(
                      color: Colors.white.withValues(
                        alpha: palette.dark ? 0.08 : 0.7,
                      ),
                      child: Center(child: ArtIcon(art, size: 64)),
                    ),
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (chapter.number != null)
                  Text(
                    'Chapter ${chapter.number}',
                    style: theme.textTheme.labelLarge?.copyWith(
                      color: tone.deepIn(palette),
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                Text(
                  chapter.name,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w800,
                    height: 1.15,
                    color: tone.deepIn(palette),
                  ),
                ),
                if (total > 0) ...[
                  const SizedBox(height: 10),
                  FilmProgressBar(
                    done: done,
                    total: total,
                    color: FilmColors.mint,
                    track: palette.dark
                        ? palette.line
                        : Colors.white.withValues(alpha: 0.8),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The one kind of button on this page: a word, a picture, the full width.
class _BigButton extends StatelessWidget {
  const _BigButton({
    required this.label,
    required this.icon,
    required this.color,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => FilledButton.icon(
    onPressed: onTap,
    style: FilledButton.styleFrom(
      backgroundColor: color,
      foregroundColor: Colors.white,
      minimumSize: const Size.fromHeight(50),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      textStyle: Theme.of(
        context,
      ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
    ),
    icon: Icon(icon, size: 26),
    label: Text(label),
  );
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, this.trailing});

  final String title;
  final String? trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      children: [
        Expanded(
          child: Text(
            title,
            style: theme.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        if (trailing != null)
          Text(
            trailing!,
            style: theme.textTheme.labelLarge?.copyWith(
              color: KidSkyPalette.of(context).lift(const Color(0xFF15803D)),
              fontWeight: FontWeight.w800,
            ),
          ),
      ],
    );
  }
}

class _ActivityTile extends StatelessWidget {
  const _ActivityTile({
    required this.number,
    required this.activity,
    required this.place,
    required this.onTap,
  });

  final int number;
  final ActivityDefinition activity;
  final SavedPlace? place;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // By day a pastel card with the tone's dark words; at night a faint wash
    // of the tone with its words lifted, never dark ink on a dark page.
    final palette = KidSkyPalette.of(context);
    final tone = toneFor(activity.title);
    final content = activity.content!;
    final saved = place;
    final inProgress = !activity.isDone && saved != null && saved.index > 0;

    final (status, statusColour) = activity.isDone
        ? ('Done', palette.lift(const Color(0xFF15803D)))
        : inProgress
        ? (
            '${content.isScored ? 'Question' : 'Card'} ${saved.index + 1} of ${content.itemCount}',
            palette.lift(const Color(0xFFB45309)),
          )
        : (
            content.isScored
                ? '${content.itemCount} questions'
                : '${content.itemCount} cards to look at',
            tone.inkIn(palette),
          );

    final action = activity.isDone
        ? 'Play again'
        : inProgress
        ? 'Continue'
        : 'Start';

    return Semantics(
      container: true,
      button: true,
      onTap: onTap,
      label: '$action. Activity $number, ${activity.title}, $status',
      excludeSemantics: true,
      child: Material(
        color: tone.washIn(palette),
        borderRadius: BorderRadius.circular(22),
        child: InkWell(
          borderRadius: BorderRadius.circular(22),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      width: 56,
                      height: 56,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(
                          alpha: palette.dark ? 0.08 : 0.75,
                        ),
                        borderRadius: BorderRadius.circular(18),
                      ),
                      alignment: Alignment.center,
                      child: KidIcon(
                        glyphForActivity(activity.type),
                        size: 30,
                        color: tone.inkIn(palette),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            activity.title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w800,
                              color: tone.deepIn(palette),
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            status,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: statusColour,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (activity.isDone) ...[
                      const SizedBox(width: 8),
                      const Icon(
                        Icons.check_circle_rounded,
                        color: FilmColors.mint,
                        size: 30,
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 12),
                _BigButton(
                  label: action,
                  icon: activity.isDone
                      ? Icons.replay_rounded
                      : Icons.play_arrow_rounded,
                  color: const Color(0xFF1E7B34),
                  onTap: onTap,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _NoActivities extends StatelessWidget {
  const _NoActivities();

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 20),
    child: Column(
      children: [
        const ArtIcon(AppIcons.storybook, size: 72),
        const SizedBox(height: 8),
        Text(
          'No activities in this chapter yet.',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
      ],
    ),
  );
}

class _Problem extends StatelessWidget {
  const _Problem({required this.message, required this.onRetry});

  final String message;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 20),
    child: Column(
      children: [
        Text(message, textAlign: TextAlign.center),
        const SizedBox(height: 10),
        FilledButton(onPressed: onRetry, child: const Text('Try again')),
      ],
    ),
  );
}
