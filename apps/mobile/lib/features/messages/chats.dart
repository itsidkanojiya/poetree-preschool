import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';

import '../../core/api/api_service.dart';
import '../../core/widgets/kid_sky.dart';
import '../../core/widgets/kid_ui.dart';
import '../../core/widgets/squish.dart';
import '../auth/auth_controller.dart';
import '../parent/children_controller.dart';

/// Chats between a parent and their child's teacher, or the school office.
///
/// One chat is one child with one person on each side. Either side writes; the
/// school can read every chat, and the chat says so. A message the writer or
/// the office removes stays in place, shown as removed.

/// Violet for the person writing from this phone, white for the other side.
const _mine = Color(0xFF6C5CE7);

class ChatPerson {
  const ChatPerson({required this.id, required this.name});

  factory ChatPerson.fromJson(Map<String, dynamic>? json) => ChatPerson(
    id: json?['id'] as String? ?? '',
    name: json?['name'] as String? ?? 'The school',
  );

  final String id;
  final String name;
}

class ChatSummary {
  ChatSummary({
    required this.id,
    required this.studentId,
    required this.studentName,
    required this.staff,
    required this.parent,
    required this.unreadCount,
    required this.waitingForReply,
    this.lastMessageAt,
  });

  factory ChatSummary.fromJson(Map<String, dynamic> json) {
    final student = json['student'] as Map<String, dynamic>? ?? const {};
    return ChatSummary(
      id: json['id'] as String,
      studentId: student['id'] as String? ?? '',
      studentName: student['name'] as String? ?? '',
      staff: ChatPerson.fromJson(json['staff'] as Map<String, dynamic>?),
      parent: ChatPerson.fromJson(json['parent'] as Map<String, dynamic>?),
      unreadCount: (json['unreadCount'] as num?)?.toInt() ?? 0,
      waitingForReply: json['waitingForReply'] as bool? ?? false,
      lastMessageAt: DateTime.tryParse(json['lastMessageAt'] as String? ?? ''),
    );
  }

  final String id;
  final String studentId;
  final String studentName;
  final ChatPerson staff;
  final ChatPerson parent;
  final int unreadCount;
  final bool waitingForReply;
  final DateTime? lastMessageAt;

  /// The other side, as seen from the signed-in person's phone. A parent sees
  /// the staff member; a teacher or the office sees the parent.
  ChatPerson otherSide(String? me) =>
      me != null && me == staff.id ? parent : staff;
}

class ChatMessageView {
  ChatMessageView({
    required this.id,
    required this.body,
    required this.deleted,
    required this.sender,
    required this.createdAt,
  });

  factory ChatMessageView.fromJson(Map<String, dynamic> json) {
    final sender = json['sender'] as Map<String, dynamic>?;
    return ChatMessageView(
      id: json['id'] as String,
      body: json['body'] as String?,
      deleted: json['deleted'] as bool? ?? false,
      sender: sender == null ? null : ChatPerson.fromJson(sender),
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
    );
  }

  final String id;
  final String? body;
  final bool deleted;
  final ChatPerson? sender;
  final DateTime? createdAt;
}

class ChatDetail {
  ChatDetail({required this.summary, required this.messages});

  factory ChatDetail.fromJson(Map<String, dynamic> json) => ChatDetail(
    summary: ChatSummary.fromJson(json),
    messages: (json['messages'] as List<dynamic>? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(ChatMessageView.fromJson)
        .toList(),
  );

  final ChatSummary summary;
  final List<ChatMessageView> messages;
}

/// The signed-in person, when there is one. The chat reads it to tell which
/// words are their own.
String? _me() => Get.isRegistered<AuthController>()
    ? Get.find<AuthController>().user.value?.id
    : null;

/// Every chat the signed-in person can see.
class ChatsController extends GetxController {
  final chats = <ChatSummary>[].obs;
  final isLoading = false.obs;
  final error = RxnString();

  /// Unread messages across every chat: the badge on the Home tile.
  int get unreadTotal => chats.fold(0, (sum, chat) => sum + chat.unreadCount);

  Future<void> load() async {
    isLoading.value = true;
    error.value = null;
    try {
      final data = await api.get<Map<String, dynamic>>(
        '/chats',
        query: {'pageSize': 100},
      );
      chats.value = (data['items'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(ChatSummary.fromJson)
          .toList();
    } on DioException {
      error.value =
          'Could not load your chats. Check your connection and try again.';
    } finally {
      isLoading.value = false;
    }
  }

  /// Who a parent can start a chat with about their child: the child's
  /// teachers, then the school office. Empty when it can't be loaded.
  Future<List<ChatPerson>> staffFor(String studentId) async {
    try {
      final data = await api.get<Map<String, dynamic>>(
        '/chats/staff/$studentId',
      );
      return (data['items'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .where((p) => p['userId'] is String)
          .map(
            (p) => ChatPerson(
              id: p['userId'] as String,
              name: p['name'] as String? ?? 'The school',
            ),
          )
          .toList();
    } on DioException {
      return const [];
    }
  }

  /// Starts a chat about a child with one person, or opens the one already
  /// there. Returns its id, or null when it could not be started.
  Future<String?> startWith({
    required String studentId,
    required String userId,
  }) async {
    try {
      final chat = await api.post<Map<String, dynamic>>(
        '/chats',
        body: {'studentId': studentId, 'userId': userId},
      );
      final summary = ChatSummary.fromJson(chat);
      if (!chats.any((c) => c.id == summary.id)) chats.insert(0, summary);
      return summary.id;
    } on DioException {
      return null;
    }
  }

  /// A teacher starts a chat with a child's parent: the first guardian on the
  /// child's record, the primary one if there is one. Returns the chat's id, or
  /// null when no parent can be reached.
  Future<String?> startWithParent({required String studentId}) async {
    try {
      final family = await api.get<Map<String, dynamic>>(
        '/chats/family/$studentId',
      );
      final parents = (family['items'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .where((g) => g['userId'] is String)
          .toList();
      if (parents.isEmpty) return null;
      final guardian = parents.firstWhere(
        (g) => g['isPrimary'] == true,
        orElse: () => parents.first,
      );

      final chat = await api.post<Map<String, dynamic>>(
        '/chats',
        body: {'studentId': studentId, 'userId': guardian['userId']},
      );
      final summary = ChatSummary.fromJson(chat);
      if (!chats.any((c) => c.id == summary.id)) chats.insert(0, summary);
      return summary.id;
    } on DioException {
      return null;
    }
  }
}

/// One chat: its messages, and whether it has been read.
class ChatController extends GetxController {
  ChatController({required this.chatId});

  final String chatId;
  final detail = Rxn<ChatDetail>();
  final isLoading = false.obs;
  final error = RxnString();

  Future<void> load() async {
    isLoading.value = true;
    error.value = null;
    try {
      final data = await api.get<Map<String, dynamic>>('/chats/$chatId');
      detail.value = ChatDetail.fromJson(data);
    } on DioException {
      error.value = 'Could not open this chat.';
    } finally {
      isLoading.value = false;
    }
  }

  /// Told to the school that the other side can see it has been read.
  Future<void> markRead() async {
    try {
      await api.post<dynamic>('/chats/$chatId/read');
    } on DioException {
      // Read again the next time it is opened.
    }
  }

  /// Sends the words. Returns the message the school now holds, or null when
  /// it did not go, so the screen can keep the words and offer to try again.
  Future<ChatMessageView?> send(String body) async {
    try {
      final data = await api.post<Map<String, dynamic>>(
        '/chats/$chatId/messages',
        body: {'body': body},
      );
      final message = ChatMessageView.fromJson(data);
      final current = detail.value;
      if (current != null) {
        detail.value = ChatDetail(
          summary: current.summary,
          messages: [...current.messages, message],
        );
      }
      return message;
    } on DioException {
      return null;
    }
  }
}

/// The chats, as a list on the sky page. Both sides start one from here with
/// New chat: a teacher picks a class and a child, a parent picks their child's
/// teacher or the school office.
class ChatsView extends StatelessWidget {
  const ChatsView({
    this.teacher = false,
    this.studentId,
    this.childName,
    super.key,
  });

  final bool teacher;

  /// The child a parent's new chat is about; the child chosen on Home when
  /// not given.
  final String? studentId;
  final String? childName;

  /// The child for a parent's New chat, if there is one.
  (String, String)? _child() {
    if (studentId != null) return (studentId!, childName ?? 'your child');
    if (!Get.isRegistered<ChildrenController>()) return null;
    final selected = Get.find<ChildrenController>().selected;
    return selected == null ? null : (selected.id, selected.firstName);
  }

  Widget? _newChatButton(BuildContext context) {
    final child = teacher ? null : _child();
    if (!teacher && child == null) return null;
    return FloatingActionButton.extended(
      onPressed: () => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        builder: (_) => teacher
            ? const _NewChatSheet()
            : _ParentNewChatSheet(studentId: child!.$1, childName: child.$2),
      ),
      icon: const Icon(Icons.add_comment_rounded),
      label: const Text('New chat'),
    );
  }

  @override
  Widget build(BuildContext context) {
    final controller = Get.isRegistered<ChatsController>()
        ? Get.find<ChatsController>()
        : Get.put(ChatsController());
    if (controller.chats.isEmpty && !controller.isLoading.value) {
      unawaited(controller.load());
    }

    return KidSkyPage(
      title: 'Chats',
      subtitle: teacher
          ? 'Talk with the families of your classes.'
          : 'Talk with your child’s teacher and the school office.',
      showChild: false,
      floatingActionButton: _newChatButton(context),
      child: Obx(() {
        final chats = controller.chats.toList();
        if (controller.isLoading.value && chats.isEmpty) {
          return const Center(child: CircularProgressIndicator());
        }
        final error = controller.error.value;
        if (error != null && chats.isEmpty) {
          return KidMessage(
            icon: Icons.forum_rounded,
            colour: _mine,
            title: 'Could not load your chats',
            text: error,
            action: 'Try again',
            onAction: controller.load,
          );
        }
        if (chats.isEmpty) {
          return RefreshIndicator(
            onRefresh: controller.load,
            child: const KidMessage(
              icon: Icons.forum_rounded,
              colour: _mine,
              title: 'No chats yet',
              text:
                  'Tap New chat to write to your child’s teacher or the '
                  'school office.',
            ),
          );
        }
        return RefreshIndicator(
          onRefresh: controller.load,
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 120),
            itemCount: chats.length,
            separatorBuilder: (_, _) => const SizedBox(height: 12),
            itemBuilder: (context, index) => _ChatRow(chat: chats[index]),
          ),
        );
      }),
    );
  }
}

class _ChatRow extends StatelessWidget {
  const _ChatRow({required this.chat});

  final ChatSummary chat;

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    final theme = Theme.of(context);
    final other = chat.otherSide(_me());
    final when = chat.lastMessageAt == null
        ? ''
        : DateFormat('d MMM, h:mm a').format(chat.lastMessageAt!.toLocal());

    return KidCard(
      onTap: () => Get.to<void>(
        () => ChatView(
          chatId: chat.id,
          title: other.name,
          subtitle: 'About ${chat.studentName}',
        ),
      ),
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          CircleAvatar(
            radius: 22,
            backgroundColor: palette.wash(_mine),
            child: Text(
              other.name.isEmpty
                  ? '?'
                  : other.name.characters.first.toUpperCase(),
              style: TextStyle(
                color: palette.dark ? palette.ink : _mine,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  other.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: palette.ink,
                    fontWeight: chat.unreadCount > 0
                        ? FontWeight.w800
                        : FontWeight.w600,
                  ),
                ),
                Text(
                  chat.studentName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: palette.quiet,
                  ),
                ),
                if (when.isNotEmpty)
                  Text(
                    when,
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: palette.quiet,
                      letterSpacing: 0,
                    ),
                  ),
                if (chat.waitingForReply)
                  Text(
                    'Waiting for a reply',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: KidPalette.sun,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
              ],
            ),
          ),
          if (chat.unreadCount > 0)
            Container(
              constraints: const BoxConstraints(minWidth: 24),
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
              decoration: BoxDecoration(
                color: _mine,
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                '${chat.unreadCount}',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// A message on this phone that has not reached the school yet.
class _Pending {
  _Pending(this.text) : failed = false;

  final String text;
  bool failed;
}

/// One chat: the school's notice, the messages, and the box to write in.
class ChatView extends StatefulWidget {
  const ChatView({
    required this.chatId,
    required this.title,
    this.subtitle,
    super.key,
  });

  final String chatId;
  final String title;
  final String? subtitle;

  @override
  State<ChatView> createState() => _ChatViewState();
}

class _ChatViewState extends State<ChatView> {
  late final ChatController _controller;
  late final bool _ownsController;
  final _draft = TextEditingController();
  final _scroll = ScrollController();
  Worker? _stopFollowing;
  final _pending = <_Pending>[];
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _ownsController = !Get.isRegistered<ChatController>(tag: widget.chatId);
    _controller = _ownsController
        ? Get.put(ChatController(chatId: widget.chatId), tag: widget.chatId)
        : Get.find<ChatController>(tag: widget.chatId);
    // The newest message is the one a parent came for: open at the foot, and
    // stay there when the chat changes.
    _stopFollowing = ever(_controller.detail, (_) => _toNewest());
    unawaited(_controller.load());
    unawaited(_controller.markRead());
  }

  void _toNewest() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  @override
  void dispose() {
    _stopFollowing?.call();
    _scroll.dispose();
    _draft.dispose();
    if (_ownsController) Get.delete<ChatController>(tag: widget.chatId);
    super.dispose();
  }

  Future<void> _send([String? retry]) async {
    final text = (retry ?? _draft.text).trim();
    if (text.length < 2 || _sending) return;
    final bubble = retry == null ? _Pending(text) : null;

    setState(() {
      if (retry == null) {
        _draft.clear();
        _pending.add(bubble!);
      } else {
        _pending.firstWhere((p) => p.text == text && p.failed).failed = false;
      }
      _sending = true;
    });
    _toNewest();

    final sent = await _controller.send(text);
    if (!mounted) return;
    setState(() {
      _sending = false;
      if (sent != null) {
        _pending.removeWhere((p) => p.text == text);
      } else {
        // Kept here, with its words, to try again.
        final mine = _pending.where((p) => p.text == text).toList();
        for (final p in mine) {
          p.failed = true;
        }
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    final theme = Theme.of(context);

    return KidSkyPage(
      title: widget.title,
      subtitle: widget.subtitle,
      showChild: false,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: palette.wash(KidPalette.sky),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Row(
                children: [
                  Icon(Icons.visibility_outlined, size: 18, color: palette.ink),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'The school can read this chat.',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: palette.ink,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          Expanded(
            child: Obx(() {
              final detail = _controller.detail.value;
              if (detail == null) {
                final error = _controller.error.value;
                return Center(
                  child: error == null
                      ? const CircularProgressIndicator()
                      : Text(
                          error,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: palette.quiet,
                          ),
                        ),
                );
              }
              final me = _me();
              return ListView(
                controller: _scroll,
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                children: [
                  for (final message in detail.messages)
                    _Bubble(
                      message: message,
                      mine: message.sender?.id == me && me != null,
                    ),
                  for (final p in _pending)
                    _PendingBubble(
                      text: p.text,
                      failed: p.failed,
                      onRetry: () => _send(p.text),
                    ),
                ],
              );
            }),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: TextField(
                      controller: _draft,
                      minLines: 1,
                      maxLines: 4,
                      maxLength: 1000,
                      textCapitalization: TextCapitalization.sentences,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        hintText: 'Write a message…',
                        counterText: '',
                        filled: true,
                        fillColor: palette.card,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(18),
                          borderSide: BorderSide(color: palette.line),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  // The app's buttons are full width by default; in this row the send
                  // button keeps to its words, or its width is unbounded.
                  FilledButton(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(88, 54),
                    ),
                    onPressed: _draft.text.trim().length < 2 || _sending
                        ? null
                        : _send,
                    child: const Text('Send'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message, required this.mine});

  final ChatMessageView message;
  final bool mine;

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    final theme = Theme.of(context);
    final removed = message.deleted;
    final ink = mine ? Colors.white : palette.ink;

    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.78,
        ),
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          color: removed
              ? Colors.transparent
              : mine
              ? _mine
              : palette.card,
          borderRadius: BorderRadius.circular(18),
          border: removed || !mine ? Border.all(color: palette.line) : null,
        ),
        child: Column(
          crossAxisAlignment: mine
              ? CrossAxisAlignment.end
              : CrossAxisAlignment.start,
          children: [
            Text(
              removed ? 'Message removed' : (message.body ?? ''),
              style: theme.textTheme.bodyMedium?.copyWith(
                color: removed ? palette.quiet : ink,
                fontStyle: removed ? FontStyle.italic : FontStyle.normal,
              ),
            ),
            if (message.createdAt != null)
              Text(
                DateFormat('h:mm a').format(message.createdAt!.toLocal()),
                style: theme.textTheme.labelSmall?.copyWith(
                  color: mine ? Colors.white70 : palette.quiet,
                  letterSpacing: 0,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _PendingBubble extends StatelessWidget {
  const _PendingBubble({
    required this.text,
    required this.failed,
    required this.onRetry,
  });

  final String text;
  final bool failed;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final palette = KidSkyPalette.of(context);
    final theme = Theme.of(context);

    return Align(
      alignment: Alignment.centerRight,
      child: Squish(
        onTap: failed ? onRetry : () {},
        child: Container(
          constraints: BoxConstraints(
            maxWidth: MediaQuery.sizeOf(context).width * 0.78,
          ),
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: failed ? palette.card : _mine.withValues(alpha: 0.7),
            borderRadius: BorderRadius.circular(18),
            border: failed ? Border.all(color: KidPalette.coral) : null,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                text,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: failed ? palette.ink : Colors.white,
                ),
              ),
              if (failed)
                Text(
                  'Not sent. Tap to try again.',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: KidPalette.coral,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A teacher picks a class, then a child, and the chat opens with that child's
/// parent. A chat that already exists is opened, not doubled.
class _NewChatSheet extends StatefulWidget {
  const _NewChatSheet();

  @override
  State<_NewChatSheet> createState() => _NewChatSheetState();
}

class _NewChatSheetState extends State<_NewChatSheet> {
  List<Map<String, dynamic>> _classes = const [];
  List<Map<String, dynamic>> _children = const [];
  String? _classLabel;
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    unawaited(_loadClasses());
  }

  Future<void> _loadClasses() async {
    try {
      final rows = await api.get<List<dynamic>>('/me/classrooms');
      _classes = rows.whereType<Map<String, dynamic>>().toList();
    } on DioException {
      _failed = true;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _openClass(Map<String, dynamic> classroom) async {
    setState(() {
      _classLabel = classroom['label'] as String?;
      _loading = true;
      _children = const [];
    });
    try {
      final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
      final sheet = await api.get<Map<String, dynamic>>(
        '/attendance/sheet',
        query: {'classroomId': classroom['id'], 'date': today},
      );
      _children = (sheet['rows'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .toList();
    } on DioException {
      _failed = true;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _startWith(Map<String, dynamic> child) async {
    final controller = Get.find<ChatsController>();
    final studentId = child['studentId'] as String;
    final name = child['fullName'] as String? ?? '';
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);

    final id = await controller.startWithParent(studentId: studentId);
    if (!mounted) return;
    if (id == null) {
      messenger.showSnackBar(
        const SnackBar(content: Text('No parent is linked to this child yet.')),
      );
      return;
    }
    navigator.pop();
    await Get.to<void>(
      () => ChatView(
        chatId: id,
        title: 'Family of $name',
        subtitle: 'About $name',
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _classLabel == null
                  ? 'Choose a class'
                  : 'Choose a child in $_classLabel',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 12),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_failed)
              const Text('Could not load your classes. Try again.')
            else if (_classLabel == null)
              for (final classroom in _classes)
                ListTile(
                  title: Text(classroom['label'] as String? ?? ''),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => _openClass(classroom),
                )
            else
              for (final child in _children)
                ListTile(
                  title: Text(child['fullName'] as String? ?? ''),
                  trailing: const Icon(Icons.chat_bubble_outline_rounded),
                  onTap: () => _startWith(child),
                ),
          ],
        ),
      ),
    );
  }
}

/// A parent picks who to write to about their child: a teacher, or the office.
/// A chat that already exists is opened, not doubled.
class _ParentNewChatSheet extends StatefulWidget {
  const _ParentNewChatSheet({required this.studentId, required this.childName});

  final String studentId;
  final String childName;

  @override
  State<_ParentNewChatSheet> createState() => _ParentNewChatSheetState();
}

class _ParentNewChatSheetState extends State<_ParentNewChatSheet> {
  List<ChatPerson> _people = const [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    final people = await Get.find<ChatsController>().staffFor(widget.studentId);
    if (mounted) {
      setState(() {
        _people = people;
        _loading = false;
      });
    }
  }

  Future<void> _startWith(ChatPerson person) async {
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final id = await Get.find<ChatsController>().startWith(
      studentId: widget.studentId,
      userId: person.id,
    );
    if (!mounted) return;
    if (id == null) {
      messenger.showSnackBar(
        const SnackBar(content: Text('Could not start the chat. Try again.')),
      );
      return;
    }
    navigator.pop();
    await Get.to<void>(
      () => ChatView(
        chatId: id,
        title: person.name,
        subtitle: 'About ${widget.childName}',
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Write to someone about ${widget.childName}',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 12),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_people.isEmpty)
              const Text('Could not load the teachers. Try again.')
            else
              for (final person in _people)
                ListTile(
                  leading: Icon(
                    person.name == 'School office'
                        ? Icons.apartment_rounded
                        : Icons.school_rounded,
                  ),
                  title: Text(person.name),
                  trailing: const Icon(Icons.chat_bubble_outline_rounded),
                  onTap: () => _startWith(person),
                ),
          ],
        ),
      ),
    );
  }
}
