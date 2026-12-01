import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/features/teacher/homework_controller.dart';
import 'package:poetree_school/features/teacher/homework_view.dart';

/// A teacher's homework: set in one step, and corrected afterwards — its
/// words, its date and which pictures it keeps.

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

Map<String, dynamic> _homework({
  String title = 'Colour the apple',
  List<String> files = const ['f1', 'f2'],
}) => {
  'id': 'h1',
  'title': title,
  'description': 'Use red.',
  'dueDate': '2026-12-10',
  'status': 'PUBLISHED',
  'allowsSubmission': true,
  'progress': {'total': 2, 'completed': 0, 'pending': 2},
  'attachments': [
    for (final id in files)
      {
        'id': id,
        'originalName': '$id.png',
        'mimeType': 'image/png',
        'url': '/api/v1/files/$id',
      },
  ],
};

class _Api implements HttpClientAdapter {
  final sent = <(String, String, Object?)>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    sent.add((options.method, options.path, options.data));
    final Object answer = switch ((options.method, options.path)) {
      ('GET', '/homework') => {
        'items': [_homework()],
        'total': 1,
      },
      ('POST', '/homework') => _homework(),
      ('PATCH', '/homework/h1') => _homework(title: 'Colour two apples'),
      // The old app asked for this after setting homework. Never again.
      _ => {
        'error': {'code': 'CONFLICT', 'message': 'Already published'},
      },
    };
    final ok = answer is! Map || !answer.containsKey('error');
    return ResponseBody.fromString(
      jsonEncode(answer),
      ok ? 200 : 409,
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

void main() {
  tearDown(Get.reset);

  test('homework is set in one call, published, with no second step', () async {
    final api = _install();
    final controller = TeacherHomeworkController(classroomId: 'c1');

    final failure = await controller.create(
      title: 'Colour the apple',
      dueDate: DateTime(2026, 12, 10),
      allowsSubmission: true,
    );

    expect(failure, isNull);
    final posts = api.sent.where((call) => call.$1 == 'POST').toList();
    expect(posts.map((call) => call.$2), ['/homework']);
    expect((posts.single.$3! as Map)['publish'], isTrue);
  });

  test('an edit sends the words, the date and the pictures kept', () async {
    final api = _install();
    final controller = TeacherHomeworkController(classroomId: 'c1');
    await controller.load();
    final homework = controller.items.single;
    expect(homework.allowsSubmission, isTrue);

    final failure = await controller.edit(
      homework,
      title: 'Colour two apples',
      description: 'Use red and green.',
      dueDate: DateTime(2026, 12, 12),
      allowsSubmission: true,
      // The second picture was taken off.
      keptFileIds: const ['f1'],
    );

    expect(failure, isNull);
    final patch = api.sent.singleWhere((call) => call.$1 == 'PATCH');
    expect(patch.$2, '/homework/h1');
    expect(patch.$3, {
      'title': 'Colour two apples',
      'description': 'Use red and green.',
      'dueDate': '2026-12-12',
      'allowsSubmission': true,
      'fileIds': ['f1'],
    });
  });

  test('a piece of homework carries up to fifteen pictures', () {
    expect(TeacherHomeworkController.maxFiles, 15);
  });

  testWidgets('each piece of homework can be opened to edit', (tester) async {
    await tester.binding.setSurfaceSize(const Size(420, 1200));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    _install();
    Get.put(TeacherHomeworkController(classroomId: 'c1'));

    await tester.pumpWidget(const GetMaterialApp(home: TeacherHomeworkView()));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    await tester.tap(find.byTooltip('Edit'));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(find.text('Edit homework'), findsOneWidget);
    // What was set is there to correct, not a blank form.
    expect(find.text('Colour the apple'), findsWidgets);
    expect(find.text('Save changes'), findsOneWidget);
    expect(find.text('2 of 15 pictures'), findsOneWidget);
  });
}
