import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/features/messages/family_messages.dart';

/// A message from the school to one family: at the top of the parent's home
/// until it is opened, and read when it is.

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

class _Api implements HttpClientAdapter {
  final sent = <(String, String, Object?)>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    sent.add((options.method, options.path, options.data));
    final Object? answer = switch ((options.method, options.path)) {
      ('GET', '/family-messages/mine') => [
        {
          'id': 'm1',
          'kind': 'FEES',
          'body': 'Please pay the pending fees as soon as possible.',
          'createdAt': '2026-12-08T04:30:00.000Z',
          'readAt': null,
          'sender': {'name': 'Mrs Rao'},
          'student': {'id': 's1', 'name': 'Aarav Shah'},
        },
        {
          'id': 'm0',
          'kind': 'GENERAL',
          'body': 'Old news.',
          'createdAt': '2026-12-01T04:30:00.000Z',
          'readAt': '2026-12-01T05:00:00.000Z',
          'sender': {'name': 'Office'},
          'student': {'id': 's1', 'name': 'Aarav Shah'},
        },
      ],
      ('POST', '/family-messages/m1/read') => '',
      ('POST', '/family-messages') => {'id': 'm9'},
      _ => null,
    };
    return ResponseBody.fromString(
      answer is String ? answer : jsonEncode(answer ?? {'error': {}}),
      answer == null
          ? 404
          : (options.method == 'POST' && answer is String ? 204 : 200),
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

_Api _install() {
  final api = _Api();
  Get.put<ApiService>(
    ApiService()
      ..client = ApiClient(_NoTokens(), dio: Dio()..httpClientAdapter = api),
  );
  return api;
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

void main() {
  tearDown(Get.reset);

  testWidgets('an unread message sits on top, and opening it reads it', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(400, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final api = _install();
    final messages = Get.put(FamilyMessagesController());

    await tester.pumpWidget(
      GetMaterialApp(
        home: Scaffold(
          body: FamilyMessageBanners(controller: messages, studentId: 's1'),
        ),
      ),
    );
    await _settle(tester);

    // Only what has not been read is on the banner.
    expect(find.text('Message from Mrs Rao'), findsOneWidget);
    expect(find.textContaining('Please pay the pending fees'), findsOneWidget);
    expect(find.textContaining('Old news'), findsNothing);

    await tester.tap(find.text('Message from Mrs Rao'));
    await _settle(tester);
    expect(find.text('Fee reminder'), findsOneWidget);
    expect(
      api.sent.map((c) => '${c.$1} ${c.$2}'),
      contains('POST /family-messages/m1/read'),
    );

    Get.back<void>();
    await _settle(tester);
    expect(find.text('Message from Mrs Rao'), findsNothing);
  });

  test('a teacher sends a message to one child’s family', () async {
    final api = _install();
    final failure = await TeacherMessages.send(
      studentId: 's1',
      kind: 'BEHAVIOUR',
      body: '  Please meet me tomorrow.  ',
    );
    expect(failure, isNull);
    final post = api.sent.singleWhere((c) => c.$1 == 'POST');
    expect(post.$2, '/family-messages');
    expect(post.$3, {
      'studentId': 's1',
      'kind': 'BEHAVIOUR',
      'body': 'Please meet me tomorrow.',
    });
  });
}
