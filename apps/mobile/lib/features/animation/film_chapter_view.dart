import 'dart:async';

import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/assets/app_assets.dart';
import '../../core/routes/app_pages.dart';
import '../../core/theme/kid_icons.dart';
import '../../core/theme/play_palette.dart';
import '../../core/widgets/art.dart';
import '../../core/widgets/authed_image.dart';
import '../activities/activity_models.dart';
import '../activities/activity_places.dart';
import '../books/book_reader_view.dart';
import 'film_controllers.dart';
import 'film_player_view.dart';
import 'film_widgets.dart';

/// One chapter, with everything in it on one screen: its video, its pages
/// to read, and its activities.
///
/// Nothing waits for anything else and nothing starts by itself: a child (or
/// the parent beside them) chooses — watch, read, or play — in any order, as
/// often as they like. Each activity shows whether it is done, part-way (and
/// where), or still to do; the chapter is finished when the video has been
/// watched and every activity is done.
class FilmChapterView extends StatefulWidget {
  const FilmChapterView({
    required this.videos,
    required this.chapterId,
    super.key,
  });

  final FilmVideosController videos;
  final String chapterId;

  @override
  State<FilmChapterView> createState() => _FilmChapterViewState();
}

class _FilmChapterViewState extends State<FilmChapterView> {
  FilmVideosController get _videos => widget.videos;

  void _play(FilmChapter chapter) {
    final hasActivities = _videos.activitiesOf(chapter.id).isNotEmpty;
    Get.to<void>(
      () => FilmPlayerView(
        videos: _videos,
        playlist: [chapter],
        startIndex: 0,
        // The finished screen leads back here, to the activities it opened.
        onActivities: hasActivities ? () => Get.back<void>() : null,
      ),
      preventDuplicates: true,
    );
  }

  /// The chapter's pages, as printed.
  void _read(FilmChapter chapter) => Get.to<void>(
    () => BookReaderView(
      id: chapter.id,
      title: chapter.name,
      pdf: chapter.pdf!,
      art: _videos.art,
    ),
  );

  Future<void> _open(ActivityDefinition activity) async {
    await Get.toNamed<void>(
      AppRoutes.activityPlay,
      arguments: {
        'activity': activity,
        'studentId': _videos.studentId,
        'startAt': _videos.places[activity.id],
        'onDone': () => _videos.markActivityDone(activity.id),
      },
    );
    // Where they left off, and the school's own word on what is done.
    await _videos.refreshPlaces();
    unawaited(_videos.loadActivities());
  }

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      final chapter = _videos.chapterById(widget.chapterId);
      if (chapter == null) {
        return Scaffold(
          appBar: AppBar(),
          body: const Center(child: Text('This chapter is no longer here.')),
        );
      }

      final activities = _videos.activitiesOf(chapter.id);
      final done = _videos.doneIn(chapter.id);
      final complete = _videos.isComplete(chapter);
      final loading = _videos.activitiesLoading.value && activities.isEmpty;
      final problem = _videos.activitiesError.value;

      final doors = <Widget>[
        if (chapter.hasFilm)
          _Door(
            icon: chapter.isWatched
                ? Icons.replay_rounded
                : Icons.play_arrow_rounded,
            title: chapter.isWatched ? 'Video watched' : 'Watch the video',
            subtitle: chapter.isWatched
                ? 'Tap to watch again'
                : chapter.has3d
                ? 'In 2D and 3D'
                : 'Tap to play',
            colors: chapter.isWatched
                ? const [FilmColors.mint, Color(0xFF1FA383)]
                : FilmColors.banner,
            done: chapter.isWatched,
            onTap: () => _play(chapter),
          ),
        if (chapter.hasPdf)
          _Door(
            icon: Icons.menu_book_rounded,
            title: 'Read the pages',
            subtitle: 'The chapter as printed',
            colors: const [FilmColors.sky, Color(0xFF2B7FD6)],
            onTap: () => _read(chapter),
          ),
      ];

      return Scaffold(
        appBar: AppBar(
          title: Text(
            _videos.subjectName,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        body: RefreshIndicator(
          onRefresh: _videos.loadActivities,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
            children: [
              _ChapterHeader(
                chapter: chapter,
                art: _videos.art,
                done: done,
                total: activities.length,
              ),
              if (doors.isNotEmpty) ...[
                const SizedBox(height: 16),
                // Side by side when there are two: the child sees both at
                // once and picks one. Tall enough to hit with a small thumb.
                IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final (index, door) in doors.indexed) ...[
                        if (index > 0) const SizedBox(width: 12),
                        Expanded(child: door),
                      ],
                    ],
                  ),
                ),
              ],
              if (complete && activities.isNotEmpty) ...[
                const SizedBox(height: 16),
                _ChapterComplete(withVideo: chapter.hasFilm),
              ],
              const SizedBox(height: 22),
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
                _Problem(message: problem, onRetry: _videos.loadActivities)
              else if (activities.isEmpty)
                const _NoActivities()
              else
                for (final (index, activity) in activities.indexed) ...[
                  _ActivityTile(
                    number: index + 1,
                    activity: activity,
                    place: _videos.places[activity.id],
                    onTap: () => _open(activity),
                  ),
                  const SizedBox(height: 10),
                ],
            ],
          ),
        ),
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
    final tone = toneFor(chapter.name);
    final cover = chapter.coverPath;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tone.wash,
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
                      color: Colors.white.withValues(alpha: 0.7),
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
                      color: tone.deep,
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
                    color: tone.deep,
                  ),
                ),
                if (total > 0) ...[
                  const SizedBox(height: 10),
                  FilmProgressBar(
                    done: done,
                    total: total,
                    color: FilmColors.mint,
                    track: Colors.white.withValues(alpha: 0.8),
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

/// One way into the chapter — the video, or its pages: a big coloured tile.
class _Door extends StatelessWidget {
  const _Door({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.colors,
    required this.onTap,
    this.done = false,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final List<Color> colors;
  final VoidCallback onTap;
  final bool done;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      label: '$title. $subtitle',
      excludeSemantics: true,
      child: Material(
        borderRadius: BorderRadius.circular(24),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Ink(
            decoration: BoxDecoration(gradient: LinearGradient(colors: colors)),
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 18),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 128),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 56,
                        height: 56,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.25),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(icon, color: Colors.white, size: 34),
                      ),
                      const Spacer(),
                      if (done)
                        const Icon(
                          Icons.check_circle_rounded,
                          color: Colors.white,
                          size: 28,
                        ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Text(
                    title,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.92),
                      fontWeight: FontWeight.w600,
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
              color: const Color(0xFF15803D),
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
    final tone = toneFor(activity.title);
    final content = activity.content!;
    final saved = place;
    final inProgress = !activity.isDone && saved != null && saved.index > 0;

    final (status, statusColour) = activity.isDone
        ? ('Done · play again any time', const Color(0xFF15803D))
        : inProgress
        ? (
            'Carry on · ${content.isScored ? 'question' : 'card'} ${saved.index + 1} of ${content.itemCount}',
            const Color(0xFFB45309),
          )
        : (
            content.isScored
                ? '${content.itemCount} questions'
                : '${content.itemCount} cards to look at',
            tone.ink,
          );

    return Semantics(
      container: true,
      button: true,
      label: 'Activity $number, ${activity.title}, $status',
      excludeSemantics: true,
      child: Material(
        color: tone.wash,
        borderRadius: BorderRadius.circular(22),
        child: InkWell(
          borderRadius: BorderRadius.circular(22),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Container(
                  width: 56,
                  height: 56,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.75),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  alignment: Alignment.center,
                  child: KidIcon(
                    glyphForActivity(activity.type),
                    size: 30,
                    color: tone.ink,
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Activity $number',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: tone.deep,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        activity.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: tone.deep,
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
                const SizedBox(width: 8),
                Icon(
                  activity.isDone
                      ? Icons.check_circle_rounded
                      : Icons.play_circle_fill_rounded,
                  color: activity.isDone ? FilmColors.mint : tone.ink,
                  size: 34,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Every activity done: the chapter is finished.
class _ChapterComplete extends StatelessWidget {
  const _ChapterComplete({required this.withVideo});

  /// Whether there was a video to watch as well.
  final bool withVideo;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFFFFF4D6), Color(0xFFE6FBF4)],
        ),
        borderRadius: BorderRadius.circular(22),
      ),
      child: Row(
        children: [
          Icon(Icons.emoji_events_rounded, color: FilmColors.sun, size: 44),
          SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Chapter completed!',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF15803D),
                  ),
                ),
                Text(
                  withVideo
                      ? 'The video and every activity are done. Well done!'
                      : 'Every activity is done. Well done!',
                ),
              ],
            ),
          ),
        ],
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
