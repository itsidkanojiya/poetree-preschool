import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/core/theme/app_theme.dart';
import 'package:poetree_school/features/messages/chats.dart';

/// Parent and teacher chat in the app: a list of chats, and a chat with its
/// messages, a reply box, and read receipts. Written before the screens.

class _NoTokens implements TokenStore {
  @override
  Future<String?> get accessToken async => 'token';
  @override
  Future<String?> get refreshToken async => null;
  @override
  Future<void> save({required String access, required String refresh}) async {}
  @override
  Future<void> clear() async {}
}

/// A school with one chat: Meera (parent) and Anita (teacher) about Aarav.
class _Api implements HttpClientAdapter {
  _Api({this.failSends = false});

  final bool failSends;
  final sent = <(String, String, Object?)>[];

  static final Map<String, dynamic> chat = {
    'id': 'c1',
    'student': {'id': 's1', 'name': 'Aarav Shah'},
    'staff': {'id': 'u-teacher', 'name': 'Anita Deshmukh'},
    'parent': {'id': 'u-parent', 'name': 'Meera Shah'},
    'lastMessageAt': '2026-12-09T04:30:00.000Z',
    'unreadCount': 2,
    'waitingForReply': true,
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    sent.add((options.method, options.path, options.data));
    final path = options.path;
    final Object? answer = switch ((options.method, path)) {
      ('GET', '/chats') => {
        'items': [chat],
        'page': 1,
        'pageSize': 100,
        'total': 1,
      },
      ('GET', '/chats/c1') => {
        ...chat,
        'messages': [
          {
            'id': 'm1',
            'body': 'Can Aarav come in late on Monday?',
            'deleted': false,
            'sender': {'id': 'u-parent', 'name': 'Meera Shah'},
            'createdAt': '2026-12-09T04:00:00.000Z',
          },
          {
            'id': 'm2',
            'body': null,
            'deleted': true,
            'sender': {'id': 'u-teacher', 'name': 'Anita Deshmukh'},
            'createdAt': '2026-12-09T04:10:00.000Z',
          },
          {
            'id': 'm3',
            'body': 'Yes, that is fine.',
            'deleted': false,
            'sender': {'id': 'u-teacher', 'name': 'Anita Deshmukh'},
            'createdAt': '2026-12-09T04:20:00.000Z',
          },
        ],
      },
      ('POST', '/chats/c1/messages') =>
        failSends
            ? null
            : {
                'id': 'm9',
                'body': (options.data as Map)['body'],
                'deleted': false,
                'sender': {'id': 'u-parent', 'name': 'Meera Shah'},
                'createdAt': '2026-12-09T05:00:00.000Z',
              },
      ('POST', '/chats/c1/read') => '',
      ('POST', '/chats') => {...chat, 'unreadCount': 0},
      ('GET', '/me/classrooms') => [
        {'id': 'k1', 'label': 'Nursery — A'},
      ],
      ('GET', '/attendance/sheet') => {
        'rows': [
          {'studentId': 's1', 'fullName': 'Aarav Shah'},
        ],
      },
      ('GET', '/chats/staff/s1') => {
        'items': [
          {'userId': 'u-teacher', 'name': 'Anita Deshmukh', 'role': 'TEACHER'},
          {'userId': 'u-office', 'name': 'School office', 'role': 'OFFICE'},
        ],
      },
      ('GET', '/chats/family/s1') => {
        'items': [
          {'userId': 'u-parent', 'name': 'Meera Shah', 'isPrimary': true},
        ],
      },
      _ => null,
    };
    final status = answer == null
        ? (failSends && options.method == 'POST' ? 500 : 404)
        : (options.method == 'POST' && answer is String ? 204 : 200);
    return ResponseBody.fromString(
      answer is String
          ? ''
          : jsonEncode(
              answer ??
                  {
                    'error': {'code': 'X', 'message': 'Could not send'},
                  },
            ),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

_Api _install({bool failSends = false}) {
  final adapter = _Api(failSends: failSends);
  Get.put<ApiService>(
    ApiService()
      ..client = ApiClient(
        _NoTokens(),
        dio: Dio()..httpClientAdapter = adapter,
      ),
  );
  return adapter;
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 12; i += 1) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

Future<void> _phone(WidgetTester tester, Size size) async {
  await tester.binding.setSurfaceSize(size);
  addTearDown(() => tester.binding.setSurfaceSize(null));
}

void main() {
  tearDown(Get.reset);

  group('the list', () {
    testWidgets(
      'shows each chat with the child, the other person and unread count',
      (tester) async {
        await _phone(tester, const Size(390, 844));
        _install();
        Get.put(ChatsController());

        await tester.pumpWidget(
          GetMaterialApp(theme: AppTheme.light, home: ChatsView()),
        );
        await _settle(tester);

        expect(find.text('Aarav Shah'), findsOneWidget);
        expect(find.text('Anita Deshmukh'), findsOneWidget);
        expect(find.text('2'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('loads the chats the person can see', (tester) async {
      final api = _install();
      final controller = Get.put(ChatsController());

      await tester.runAsync(controller.load);

      expect(api.sent.map((s) => s.$2), contains('/chats'));
      expect(controller.chats.single.id, 'c1');
      expect(controller.chats.single.unreadCount, 2);
      expect(controller.chats.single.waitingForReply, isTrue);
    });
  });

  group('a chat', () {
    testWidgets(
      'shows that the school can read it, and whose words are whose',
      (tester) async {
        await _phone(tester, const Size(390, 844));
        _install();
        Get.put(ChatController(chatId: 'c1'));

        await tester.pumpWidget(
          const GetMaterialApp(
            home: ChatView(chatId: 'c1', title: 'Anita Deshmukh'),
          ),
        );
        await _settle(tester);

        expect(find.text('The school can read this chat.'), findsOneWidget);
        expect(find.text('Can Aarav come in late on Monday?'), findsOneWidget);
        expect(find.text('Yes, that is fine.'), findsOneWidget);
        expect(find.text('Message removed'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('opening it marks it read', (tester) async {
      final api = _install();
      final controller = Get.put(ChatController(chatId: 'c1'), tag: 'c1');

      await tester.runAsync(controller.markRead);

      expect(
        api.sent.map((s) => '${s.$1} ${s.$2}'),
        contains('POST /chats/c1/read'),
      );
    });

    testWidgets('send is off for an empty box, and a sent message clears it', (
      tester,
    ) async {
      await _phone(tester, const Size(390, 844));
      final api = _install();
      Get.put(ChatController(chatId: 'c1'));

      await tester.pumpWidget(
        const GetMaterialApp(
          home: ChatView(chatId: 'c1', title: 'Anita Deshmukh'),
        ),
      );
      await _settle(tester);

      final send = find.widgetWithText(FilledButton, 'Send');
      expect(tester.widget<FilledButton>(send).onPressed, isNull);

      await tester.enterText(find.byType(TextField), 'See you on Monday.');
      await _settle(tester);
      await tester.tap(send);
      await _settle(tester);

      expect(
        api.sent.where((s) => s.$1 == 'POST' && s.$2 == '/chats/c1/messages'),
        hasLength(1),
      );
      expect(find.text('See you on Monday.'), findsOneWidget);
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller?.text,
        '',
      );
    });

    testWidgets(
      'a message that does not send keeps its words and offers to try again',
      (tester) async {
        await _phone(tester, const Size(390, 844));
        _install(failSends: true);
        Get.put(ChatController(chatId: 'c1'));

        await tester.pumpWidget(
          const GetMaterialApp(
            home: ChatView(chatId: 'c1', title: 'Anita Deshmukh'),
          ),
        );
        await _settle(tester);

        await tester.enterText(find.byType(TextField), 'Still here.');
        await _settle(tester);
        await tester.tap(find.widgetWithText(FilledButton, 'Send'));
        await _settle(tester);

        expect(find.text('Still here.'), findsOneWidget);
        expect(find.text('Not sent. Tap to try again.'), findsOneWidget);
      },
    );

    testWidgets('draws in dark mode too, from the list', (tester) async {
      await _phone(tester, const Size(390, 844));
      _install();
      Get.put(ChatsController());

      await tester.pumpWidget(
        GetMaterialApp(
          theme: AppTheme.light,
          darkTheme: AppTheme.dark,
          themeMode: ThemeMode.dark,
          home: const ChatsView(),
        ),
      );
      await _settle(tester);
      await tester.tap(find.text('Anita Deshmukh'));
      await _settle(tester);
      await _settle(tester);

      expect(tester.takeException(), isNull);
      expect(find.text('The school can read this chat.'), findsOneWidget);
    });

    testWidgets('fits a 320 px phone', (tester) async {
      await _phone(tester, const Size(320, 640));
      _install();
      Get.put(ChatController(chatId: 'c1'));

      await tester.pumpWidget(
        const GetMaterialApp(
          home: ChatView(chatId: 'c1', title: 'Anita Deshmukh'),
        ),
      );
      await _settle(tester);

      expect(tester.takeException(), isNull);
    });
  });

  group('a parent starting a chat', () {
    testWidgets(
      'New chat lists the teacher and the office, and a tap opens the chat',
      (tester) async {
        await _phone(tester, const Size(390, 844));
        final api = _install();
        Get.put(ChatsController());

        await tester.pumpWidget(
          GetMaterialApp(
            theme: AppTheme.light,
            home: const ChatsView(studentId: 's1', childName: 'Aarav'),
          ),
        );
        await _settle(tester);
        await tester.tap(find.widgetWithText(FloatingActionButton, 'New chat'));
        await _settle(tester);

        expect(find.text('School office'), findsOneWidget);
        expect(find.text('Anita Deshmukh'), findsWidgets);

        await tester.tap(find.text('School office'));
        await _settle(tester);
        await _settle(tester);

        final post = api.sent.firstWhere(
          (s) => s.$1 == 'POST' && s.$2 == '/chats',
        );
        expect(post.$3, {'studentId': 's1', 'userId': 'u-office'});
        expect(find.text('The school can read this chat.'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  });

  group('a teacher starting a chat', () {
    testWidgets(
      'New chat lists the children of a class, and a tap opens the chat',
      (tester) async {
        await _phone(tester, const Size(390, 844));
        _install();
        Get.put(ChatsController());

        await tester.pumpWidget(
          GetMaterialApp(theme: AppTheme.light, home: ChatsView(teacher: true)),
        );
        await _settle(tester);
        await tester.tap(find.widgetWithText(FloatingActionButton, 'New chat'));
        await _settle(tester);
        await tester.tap(find.text('Nursery — A'));
        await _settle(tester);

        expect(find.text('Aarav Shah'), findsWidgets);
        await tester.tap(find.text('Aarav Shah').last);
        await _settle(tester);
        await _settle(tester);

        expect(find.text('The school can read this chat.'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('starts it with a parent of the child, and returns its id', (
      tester,
    ) async {
      final api = _install();
      final controller = Get.put(ChatsController());

      final id = await tester.runAsync(
        () => controller.startWithParent(studentId: 's1'),
      );

      expect(id, 'c1');
      final post = api.sent.firstWhere(
        (s) => s.$1 == 'POST' && s.$2 == '/chats',
      );
      expect(post.$3, {'studentId': 's1', 'userId': 'u-parent'});
    });
  });
}
