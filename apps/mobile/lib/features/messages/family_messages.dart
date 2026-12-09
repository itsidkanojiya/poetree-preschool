import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';

import '../../core/api/api_service.dart';
import '../../core/widgets/kid_sky.dart';
import '../../core/widgets/squish.dart';

/// Messages from the school to one family — "please pay the fees", "about
/// your child's behaviour".
///
/// For a parent they sit at the top of the child's home until opened; opening
/// one tells the school it was read. A teacher sends them from their classes.

/// What each kind is called, as the school's side names them.
const familyMessageKindLabels = {
  'FEES': 'Fee reminder',
  'BEHAVIOUR': 'Behaviour',
  'CONTACT': 'Please contact us',
  'GENERAL': 'Message',
};

/// The words each kind starts from, the same as the school portal's.
const familyMessageTemplates = {
  'FEES':
      'Dear parent, your child’s school fees are still pending. Please pay them as soon as possible, or contact the school office if you need help.',
  'BEHAVIOUR':
      'Dear parent, we would like to talk to you about your child’s behaviour in class. Please contact the class teacher at your earliest convenience.',
  'CONTACT':
      'Dear parent, please contact the school office as soon as you can. Thank you.',
  'GENERAL': '',
};

class FamilyMessage {
  FamilyMessage({
    required this.id,
    required this.kind,
    required this.body,
    required this.createdAt,
    required this.senderName,
    required this.studentId,
    required this.studentName,
    this.readAt,
  });

  factory FamilyMessage.fromJson(Map<String, dynamic> json) {
    final sender = json['sender'] as Map<String, dynamic>? ?? const {};
    final student = json['student'] as Map<String, dynamic>? ?? const {};
    return FamilyMessage(
      id: json['id'] as String,
      kind: json['kind'] as String? ?? 'GENERAL',
      body: json['body'] as String? ?? '',
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
      readAt: DateTime.tryParse(json['readAt'] as String? ?? ''),
      senderName: sender['name'] as String? ?? 'The school',
      studentId: student['id'] as String? ?? '',
      studentName: student['name'] as String? ?? '',
    );
  }

  final String id;
  final String kind;
  final String body;
  final DateTime? createdAt;

  /// Set when the parent opens it — straight away on the phone, before the
  /// school has answered.
  DateTime? readAt;
  final String senderName;
  final String studentId;
  final String studentName;

  bool get isRead => readAt != null;
  String get kindLabel => familyMessageKindLabels[kind] ?? 'Message';
}

/// The signed-in parent's messages.
class FamilyMessagesController extends GetxController {
  final messages = <FamilyMessage>[].obs;

  @override
  void onInit() {
    super.onInit();
    unawaited(load());
  }

  Future<void> load() async {
    try {
      final rows = await api.get<List<dynamic>>('/family-messages/mine');
      messages.value = rows
          .whereType<Map<String, dynamic>>()
          .map(FamilyMessage.fromJson)
          .toList();
    } on DioException {
      // The banner is extra: the home screen works without it.
    }
  }

  /// Not yet opened, for one child — newest first.
  List<FamilyMessage> unreadFor(String studentId) =>
      messages.where((m) => !m.isRead && m.studentId == studentId).toList();

  /// Shown as read at once; the school is told in the background.
  Future<void> markRead(FamilyMessage message) async {
    if (message.isRead) return;
    message.readAt = DateTime.now();
    messages.refresh();
    try {
      await api.post<dynamic>('/family-messages/${message.id}/read');
    } on DioException {
      // Marked again the next time it is opened.
    }
  }
}

/// The unread messages for this child, at the top of their home.
class FamilyMessageBanners extends StatelessWidget {
  const FamilyMessageBanners({
    required this.controller,
    required this.studentId,
    super.key,
  });

  final FamilyMessagesController controller;
  final String studentId;

  @override
  Widget build(BuildContext context) {
    return Obx(() {
      final unread = controller.unreadFor(studentId);
      if (unread.isEmpty) return const SizedBox.shrink();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final message in unread) ...[
            _Banner(
              message: message,
              onTap: () {
                unawaited(controller.markRead(message));
                Get.to<void>(() => FamilyMessageView(message: message));
              },
            ),
            const SizedBox(height: 10),
          ],
        ],
      );
    });
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.message, required this.onTap});

  final FamilyMessage message;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      container: true,
      button: true,
      label: 'Message from ${message.senderName}. ${message.body}',
      excludeSemantics: true,
      child: Squish(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFFE5484D), Color(0xFFF0648C)],
            ),
            borderRadius: BorderRadius.circular(20),
            boxShadow: [
              BoxShadow(
                color: const Color(0xFFE5484D).withValues(alpha: 0.25),
                blurRadius: 12,
                offset: const Offset(0, 5),
              ),
            ],
          ),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.25),
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.mark_email_unread_rounded,
                  color: Colors.white,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Message from ${message.senderName}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.labelLarge?.copyWith(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      message.body,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: Colors.white,
                      ),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: Colors.white),
            ],
          ),
        ),
      ),
    );
  }
}

/// One message, in full.
class FamilyMessageView extends StatelessWidget {
  const FamilyMessageView({required this.message, super.key});

  final FamilyMessage message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final when = message.createdAt == null
        ? ''
        : DateFormat('d MMM, h:mm a').format(message.createdAt!.toLocal());
    final palette = KidSkyPalette.of(context);
    const red = Color(0xFFE5484D);
    // On the sky with the rest of the family's pages, in one card.
    return KidSkyPage(
      title: 'Message from school',
      subtitle: message.studentName.isEmpty
          ? null
          : 'About ${message.studentName}',
      badge: 'assets/announcements_settings_ui/megaphone.svg',
      badgeColour: red,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 120),
        children: [
          KidCard(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: palette.wash(red),
                    borderRadius: BorderRadius.circular(99),
                  ),
                  child: Text(
                    message.kindLabel,
                    style: TextStyle(
                      color: palette.dark
                          ? const Color(0xFFFF9C9F)
                          : const Color(0xFFB42318),
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  message.senderName,
                  style: theme.textTheme.titleLarge?.copyWith(
                    color: palette.ink,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                if (when.isNotEmpty)
                  Text(
                    when,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: palette.quiet,
                    ),
                  ),
                const SizedBox(height: 16),
                Text(
                  message.body,
                  style: theme.textTheme.bodyLarge?.copyWith(
                    color: palette.ink,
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

/// Sending from the teacher's app.
abstract final class TeacherMessages {
  /// Returns null when sent, or a sentence to show the teacher.
  static Future<String?> send({
    required String studentId,
    required String kind,
    required String body,
  }) async {
    final text = body.trim();
    if (text.length < 2) return 'Write the message first.';
    try {
      await api.post<dynamic>(
        '/family-messages',
        body: {'studentId': studentId, 'kind': kind, 'body': text},
      );
      return null;
    } on DioException catch (e) {
      final payload = e.response?.data;
      return payload is Map && payload['error'] is Map
          ? (payload['error'] as Map)['message']?.toString() ??
                'Could not send the message.'
          : 'Could not send the message. Check your connection.';
    }
  }
}

/// A teacher's class: each child, and a message to their parents.
class TeacherMessagesView extends StatefulWidget {
  const TeacherMessagesView({
    required this.classroomId,
    required this.classroomLabel,
    super.key,
  });

  final String classroomId;
  final String classroomLabel;

  @override
  State<TeacherMessagesView> createState() => _TeacherMessagesViewState();
}

class _TeacherMessagesViewState extends State<TeacherMessagesView> {
  List<(String, String)>? _children;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
      final sheet = await api.get<Map<String, dynamic>>(
        '/attendance/sheet',
        query: {'classroomId': widget.classroomId, 'date': today},
      );
      final rows = (sheet['rows'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .map((r) => (r['studentId'] as String, r['fullName'] as String))
          .toList();
      if (mounted) setState(() => _children = rows);
    } on DioException {
      if (mounted) setState(() => _error = 'Could not load the class.');
    }
  }

  Future<void> _compose(String studentId, String name) async {
    var kind = 'FEES';
    final text = TextEditingController(text: familyMessageTemplates['FEES']);
    final send = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(
          left: 20,
          right: 20,
          top: 20,
          bottom: MediaQuery.of(sheetContext).viewInsets.bottom + 20,
        ),
        child: StatefulBuilder(
          builder: (context, setState) => Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Message $name’s parents',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final option in familyMessageKindLabels.keys)
                    ChoiceChip(
                      label: Text(familyMessageKindLabels[option]!),
                      selected: kind == option,
                      onSelected: (_) => setState(() {
                        // A template replaces the words only while they are
                        // still a template's.
                        if (familyMessageTemplates.values.contains(text.text)) {
                          text.text = familyMessageTemplates[option] ?? '';
                        }
                        kind = option;
                      }),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: text,
                maxLines: 5,
                maxLength: 1000,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(labelText: 'Message'),
              ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: () => Navigator.of(sheetContext).pop(true),
                child: const Text('Send message'),
              ),
            ],
          ),
        ),
      ),
    );
    if (send != true || !mounted) return;
    final failure = await TeacherMessages.send(
      studentId: studentId,
      kind: kind,
      body: text.text,
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(
            failure ??
                'Sent. The parents are told on their phone; you will see when they read it in the portal.',
          ),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final children = _children;
    return Scaffold(
      appBar: AppBar(title: Text('Message parents · ${widget.classroomLabel}')),
      body: children == null
          ? Center(
              child: _error != null
                  ? Text(_error!)
                  : const CircularProgressIndicator(),
            )
          : ListView.separated(
              padding: const EdgeInsets.symmetric(vertical: 8),
              itemCount: children.length,
              separatorBuilder: (_, _) => const Divider(height: 1),
              itemBuilder: (context, index) {
                final (id, name) = children[index];
                return ListTile(
                  title: Text(name),
                  trailing: const Icon(Icons.mark_email_unread_outlined),
                  onTap: () => _compose(id, name),
                );
              },
            ),
    );
  }
}
