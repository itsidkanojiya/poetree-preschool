import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';

import '../../core/widgets/kid_sky.dart';
import 'inbox_controller.dart';

/// Icons chosen so the list is scannable without reading — a parent checks this
/// in bursts, usually one-handed.
IconData _iconFor(String type) {
  if (type == 'FAMILY_MESSAGE') return Icons.mark_email_unread_outlined;
  if (type.startsWith('ATTENDANCE')) return Icons.event_available_outlined;
  if (type.startsWith('HOMEWORK')) return Icons.menu_book_outlined;
  if (type.startsWith('FEE') || type.startsWith('PAYMENT')) {
    return Icons.receipt_long_outlined;
  }
  if (type.startsWith('NOTICE')) return Icons.campaign_outlined;
  if (type.startsWith('RESULT')) return Icons.assignment_outlined;
  if (type.startsWith('CERTIFICATE')) return Icons.workspace_premium_outlined;
  return Icons.notifications_none;
}

/// Each kind of message its own colour, as the rest of the app colours them.
Color _colourFor(String type) {
  // A message about this child from the school: urgent, so red.
  if (type == 'FAMILY_MESSAGE') return const Color(0xFFE5484D);
  if (type.startsWith('ATTENDANCE')) return const Color(0xFF2E9469);
  if (type.startsWith('HOMEWORK')) return const Color(0xFFE8A33D);
  if (type.startsWith('FEE') || type.startsWith('PAYMENT')) {
    return const Color(0xFFE05A47);
  }
  if (type.startsWith('NOTICE')) return const Color(0xFF7A5AF8);
  if (type.startsWith('RESULT')) return const Color(0xFF3B93C4);
  if (type.startsWith('CERTIFICATE')) return const Color(0xFFF7A928);
  return const Color(0xFF7A5AF8);
}

String _when(String iso) {
  final at = DateTime.tryParse(iso);
  if (at == null) return '';

  final age = DateTime.now().difference(at);
  if (age.inMinutes < 1) return 'just now';
  if (age.inHours < 1) return '${age.inMinutes}m ago';
  if (age.inHours < 24) return '${age.inHours}h ago';
  if (age.inDays < 7) return '${age.inDays}d ago';
  return DateFormat('d MMM').format(at);
}

class InboxView extends GetView<InboxController> {
  const InboxView({super.key});

  @override
  Widget build(BuildContext context) {
    // On the sky, like Announcements: the same app wherever a parent taps.
    return KidSkyPage(
      title: 'Messages',
      subtitle: 'Everything the school has sent you.',
      badge: 'assets/announcements_settings_ui/megaphone.svg',
      badgeColour: const Color(0xFF7A5AF8),
      child: Obx(() {
        final items = controller.items.toList();
        if (controller.isLoading.value && items.isEmpty) {
          return const Center(child: CircularProgressIndicator());
        }
        final error = controller.error.value;
        if (error != null && items.isEmpty) {
          return KidMessage(
            icon: Icons.notifications_none_rounded,
            title: 'Could not load your messages',
            text: error,
            action: 'Try again',
            onAction: controller.load,
          );
        }
        if (items.isEmpty) {
          return RefreshIndicator(
            onRefresh: controller.load,
            child: const KidMessage(
              icon: Icons.notifications_none_rounded,
              title: 'No messages',
              text: 'Anything the school sends you will appear here.',
            ),
          );
        }

        final unread = controller.unread.value;
        return RefreshIndicator(
          onRefresh: controller.load,
          child: ListView(
            // Room at the bottom so the last card scrolls clear of the grass.
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 120),
            children: [
              if (unread > 0)
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(
                    onPressed: controller.markAllRead,
                    child: const Text('Mark all read'),
                  ),
                ),
              for (final item in items) ...[
                _MessageCard(
                  item: item,
                  onTap: () => controller.markRead(item),
                ),
                const SizedBox(height: 10),
              ],
            ],
          ),
        );
      }),
    );
  }
}

/// One message: its kind as a coloured icon, the words, and when.
class _MessageCard extends StatelessWidget {
  const _MessageCard({required this.item, required this.onTap});

  final InboxItem item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    final theme = Theme.of(context);
    final colour = _colourFor(item.type);

    return KidCard(
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: palette.wash(colour),
              shape: BoxShape.circle,
            ),
            child: Icon(_iconFor(item.type), size: 22, color: colour),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  item.title,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: palette.ink,
                    // Weight carries unread, not colour alone — it survives
                    // being read in sunlight on a cheap screen.
                    fontWeight: item.isUnread
                        ? FontWeight.w800
                        : FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  item.body,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: palette.quiet,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                _when(item.createdAt),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: palette.quiet,
                ),
              ),
              if (item.isUnread) ...[
                const SizedBox(height: 6),
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: colour,
                    shape: BoxShape.circle,
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// The bell, with its count, for an app bar.
class InboxButton extends StatelessWidget {
  const InboxButton({required this.onOpen, super.key});

  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    if (!Get.isRegistered<InboxController>()) {
      return IconButton(
        onPressed: onOpen,
        icon: const Icon(Icons.notifications_none),
        tooltip: 'Messages',
      );
    }

    final controller = Get.find<InboxController>();

    return Obx(() {
      final count = controller.unread.value;

      return Stack(
        alignment: Alignment.center,
        children: [
          IconButton(
            onPressed: onOpen,
            icon: const Icon(Icons.notifications_none),
            tooltip: 'Messages',
          ),
          if (count > 0)
            Positioned(
              top: 8,
              right: 6,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.error,
                  borderRadius: BorderRadius.circular(9),
                ),
                constraints: const BoxConstraints(minWidth: 17),
                child: Text(
                  count > 99 ? '99+' : '$count',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.onError,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
        ],
      );
    });
  }
}
