import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';

import '../../core/widgets/kid_sky.dart';
import 'stream_controller.dart';

String _when(String iso) {
  final at = DateTime.tryParse(iso);
  return at == null ? '' : DateFormat('d MMM, h:mm a').format(at);
}

class StreamView extends GetView<ClassStreamController> {
  const StreamView({super.key});

  @override
  Widget build(BuildContext context) {
    final empty = controller.canPost
        ? 'Share an announcement or a worksheet with the class.'
        : 'Announcements and materials from the class will appear here.';

    // On the sky, like Announcements: a parent finds the class's news in the
    // same place, drawn the same way.
    return KidSkyPage(
      title: 'Class stream',
      subtitle: 'Updates and materials from the class.',
      badge: 'assets/announcements_settings_ui/book.svg',
      badgeColour: const Color(0xFF7A5AF8),
      floatingActionButton: controller.canPost
          ? FloatingActionButton.extended(
              onPressed: () => _compose(context),
              icon: const Icon(Icons.add),
              label: const Text('Post'),
            )
          : null,
      child: Obx(() {
        final posts = controller.posts.toList();
        if (controller.isLoading.value && posts.isEmpty) {
          return const Center(child: CircularProgressIndicator());
        }
        final error = controller.error.value;
        if (error != null && posts.isEmpty) {
          return KidMessage(
            icon: Icons.forum_rounded,
            title: 'Could not load the stream',
            text: error,
            action: 'Try again',
            onAction: controller.load,
          );
        }
        if (posts.isEmpty) {
          return RefreshIndicator(
            onRefresh: controller.load,
            child: KidMessage(
              icon: Icons.forum_rounded,
              title: 'Nothing posted yet',
              text: empty,
            ),
          );
        }
        return RefreshIndicator(
          onRefresh: controller.load,
          child: ListView.separated(
            // Room at the bottom for the grass and a teacher's Post button.
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 120),
            itemCount: posts.length,
            separatorBuilder: (_, _) => const SizedBox(height: 12),
            itemBuilder: (context, index) => _PostCard(post: posts[index]),
          ),
        );
      }),
    );
  }

  Future<void> _compose(BuildContext context) async {
    final titleField = TextEditingController();
    final bodyField = TextEditingController();
    var isMaterial = false;

    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(
          left: 20,
          right: 20,
          top: 20,
          // Keeps the fields above the keyboard on a small phone.
          bottom: MediaQuery.of(sheetContext).viewInsets.bottom + 20,
        ),
        child: StatefulBuilder(
          builder: (context, setState) => Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Post to the class',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 16),
              TextField(
                controller: titleField,
                autofocus: true,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(labelText: 'Title'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: bodyField,
                maxLines: 4,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(
                  labelText: 'Details (optional)',
                ),
              ),
              const SizedBox(height: 12),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: isMaterial,
                onChanged: (value) => setState(() => isMaterial = value),
                title: const Text('This is a material'),
                subtitle: const Text('Rather than an announcement'),
              ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: () => Navigator.of(sheetContext).pop(true),
                child: const Text('Post'),
              ),
            ],
          ),
        ),
      ),
    );

    if (confirmed != true) return;
    if (titleField.text.trim().length < 2) return;

    final failure = await controller.post(
      title: titleField.text,
      body: bodyField.text,
      isMaterial: isMaterial,
    );

    if (!context.mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(content: Text(failure ?? 'Posted to the class.')),
      );
  }
}

/// One post: an announcement or a material, its words, who and when.
class _PostCard extends StatelessWidget {
  const _PostCard({required this.post});

  final StreamPost post;

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    final theme = Theme.of(context);
    final colour = post.isMaterial
        ? const Color(0xFF3B93C4)
        : const Color(0xFF7A5AF8);

    return KidCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: palette.wash(colour),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  post.isMaterial
                      ? Icons.attach_file_rounded
                      : Icons.campaign_rounded,
                  size: 20,
                  color: colour,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  post.title,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: palette.ink,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          if (post.body != null && post.body!.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(
              post.body!,
              style: theme.textTheme.bodyMedium?.copyWith(color: palette.ink),
            ),
          ],
          const SizedBox(height: 10),
          Text(
            [
              post.createdBy,
              _when(post.publishedAt),
              if (post.attachmentCount > 0)
                '${post.attachmentCount} attachment${post.attachmentCount == 1 ? '' : 's'}',
            ].where((s) => s.isNotEmpty).join(' · '),
            style: theme.textTheme.bodySmall?.copyWith(color: palette.quiet),
          ),
        ],
      ),
    );
  }
}
