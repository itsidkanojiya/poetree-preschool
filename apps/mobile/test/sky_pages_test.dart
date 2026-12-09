import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/core/theme/app_theme.dart';
import 'package:poetree_school/core/widgets/kid_sky.dart';
import 'package:poetree_school/features/gallery/gallery_view.dart';
import 'package:poetree_school/features/notifications/inbox_controller.dart';
import 'package:poetree_school/features/notifications/inbox_view.dart';
import 'package:poetree_school/features/stream/stream_controller.dart';
import 'package:poetree_school/features/stream/stream_view.dart';

/// Gallery, Messages and the class stream are drawn on the sky, like
/// Announcements and Attendance beside them — in light and in dark — with
/// the same card when there is nothing yet, and their own cards when there is.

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
  _Api(this.respond);

  final Object? Function(String path) respond;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final answer = respond(options.path);
    return ResponseBody.fromString(
      jsonEncode(
        answer ??
            {
              'error': {'code': 'X', 'message': 'Not found'},
            },
      ),
      answer == null ? 404 : 200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void _install(Object? Function(String path) respond) {
  Get.put<ApiService>(
    ApiService()
      ..client = ApiClient(
        _NoTokens(),
        dio: Dio()..httpClientAdapter = _Api(respond),
      ),
  );
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 12; i += 1) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

Future<void> _show(WidgetTester tester, Widget page, ThemeMode mode) async {
  await tester.binding.setSurfaceSize(const Size(390, 844));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(
    GetMaterialApp(
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: mode,
      home: page,
    ),
  );
  await _settle(tester);
}

void main() {
  tearDown(Get.reset);

  for (final mode in [ThemeMode.light, ThemeMode.dark]) {
    final theme = mode.name;

    testWidgets('an empty gallery is on the sky, in $theme', (tester) async {
      _install((path) => path.endsWith('/gallery') ? <Object>[] : null);
      Get.put(GalleryController(studentId: 's1'));

      await _show(tester, const GalleryView(), mode);

      expect(find.byType(KidSkyPage), findsOneWidget);
      expect(find.text('Gallery'), findsOneWidget);
      expect(find.byType(KidMessage), findsOneWidget);
      expect(find.text('No photos yet'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('messages are cards on the sky, in $theme', (tester) async {
      _install(
        (path) => path == '/notifications'
            ? {
                'unread': 1,
                'items': [
                  {
                    'id': 'n1',
                    'type': 'HOMEWORK_PUBLISHED',
                    'title': 'New homework',
                    'body': 'Colour the apple.',
                    'createdAt': DateTime.now().toIso8601String(),
                    'readAt': null,
                  },
                ],
              }
            : null,
      );
      Get.put(InboxController());

      await _show(tester, const InboxView(), mode);

      expect(find.byType(KidSkyPage), findsOneWidget);
      expect(find.text('New homework'), findsOneWidget);
      expect(find.byType(KidCard), findsWidgets);
      expect(find.text('Mark all read'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('an empty class stream is on the sky, in $theme', (
      tester,
    ) async {
      _install((path) => path == '/classroom-posts' ? <Object>[] : null);
      Get.put(ClassStreamController(classroomId: 'c1', canPost: false));

      await _show(tester, const StreamView(), mode);

      expect(find.byType(KidSkyPage), findsOneWidget);
      expect(find.text('Nothing posted yet'), findsOneWidget);
      // Parents read the stream; only a teacher has the Post button.
      expect(find.text('Post'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('a teacher keeps the Post button on the sky', (tester) async {
    _install((path) => path == '/classroom-posts' ? <Object>[] : null);
    Get.put(ClassStreamController(classroomId: 'c1', canPost: true));

    await _show(tester, const StreamView(), ThemeMode.light);

    expect(find.text('Post'), findsOneWidget);
  });
}
