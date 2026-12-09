import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/features/auth/auth_controller.dart';
import 'package:poetree_school/features/parent/child_controller.dart';
import 'package:poetree_school/features/parent/children_controller.dart';
import 'package:poetree_school/features/parent/parent_home_view.dart';

/// The phone's own back button on the parent's tabs.
///
/// "My Books" on Home does not open a page: it moves to the Learning tab. Back
/// from there used to close the app, because the tabs are one page and there
/// was nothing to go back to. Back on a tab now goes Home first, the way the
/// bottom bar reads, and only Home lets the app close.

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

/// A school that has one child and nothing else to say.
class _Api implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final Object? answer = switch (options.path) {
      '/me/children' => [
        {
          'id': 's1',
          'fullName': 'Aarav Shah',
          'admissionNo': 'A1',
          'classroom': {'id': 'c1', 'label': 'Nursery — A'},
        },
      ],
      '/attendance/children/s1' => <String, dynamic>{'days': <Object>[]},
      '/homework' || '/notices' => <String, dynamic>{'items': <Object>[]},
      '/progress/students/s1' => <String, dynamic>{'skills': <Object>[]},
      _ => null,
    };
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

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 12; i += 1) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

Future<ChildrenController> _open(WidgetTester tester, int tab) async {
  await tester.binding.setSurfaceSize(const Size(390, 1400));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  Get.put<ApiService>(
    ApiService()
      ..client = ApiClient(_NoTokens(), dio: Dio()..httpClientAdapter = _Api()),
  );
  Get.put(AuthController());
  final children = Get.put(ChildrenController());
  Get.put(ChildController(children));
  children.tab.value = tab;

  await tester.pumpWidget(const GetMaterialApp(home: ParentHomeView()));
  await _settle(tester);
  return children;
}

void main() {
  tearDown(Get.reset);

  for (final (name, tab) in [
    ('Learning', ChildrenController.learningTab),
    ('Progress', ChildrenController.progressTab),
    ('Settings', ChildrenController.settingsTab),
  ]) {
    testWidgets('back on $name goes Home and keeps the app open', (
      tester,
    ) async {
      final children = await _open(tester, tab);

      // What the phone's back button (or the back swipe) does.
      final kept = await tester.binding.handlePopRoute();
      await _settle(tester);

      expect(kept, isTrue, reason: 'the app must not close');
      expect(children.tab.value, ChildrenController.homeTab);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('back on Home lets the app close, as before', (tester) async {
    await _open(tester, ChildrenController.homeTab);

    final kept = await tester.binding.handlePopRoute();

    expect(kept, isFalse);
  });
}
