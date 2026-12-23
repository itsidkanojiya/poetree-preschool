import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/core/widgets/art.dart';
import 'package:poetree_school/features/auth/auth_controller.dart';
import 'package:poetree_school/features/parent/child_controller.dart';
import 'package:poetree_school/features/parent/children_controller.dart';
import 'package:poetree_school/features/parent/parent_home_view.dart';

/// The child's front page: nine picture tiles with only their names under
/// them, and nothing below the tiles.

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

/// A school with one child and nothing waiting for them.
class _Api implements HttpClientAdapter {
  _Api({required this.games});

  /// Whether the publisher has the games switched on.
  final bool games;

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
      '/fees/students/s1/ledger' => <String, dynamic>{'invoices': <Object>[]},
      '/tracing' => <String, dynamic>{'enabled': true},
      '/games' => {
        'enabled': games,
        'games': [
          {'id': 'g1'},
        ],
      },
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

Future<void> _open(
  WidgetTester tester, {
  bool games = true,
  Size size = const Size(390, 1400),
}) async {
  await tester.binding.setSurfaceSize(size);
  addTearDown(() => tester.binding.setSurfaceSize(null));
  Get.put<ApiService>(
    ApiService()
      ..client = ApiClient(
        _NoTokens(),
        dio: Dio()..httpClientAdapter = _Api(games: games),
      ),
  );
  Get.put(AuthController());
  final children = Get.put(ChildrenController());
  Get.put(ChildController(children));

  await tester.pumpWidget(const GetMaterialApp(home: ParentHomeView()));
  await _settle(tester);
}

void main() {
  tearDown(Get.reset);

  testWidgets('each tile has its name and nothing under it', (tester) async {
    await _open(tester);

    for (final name in [
      'My Books',
      'Tracing',
      'Announcement',
      'Gallery',
      'Chat',
      'Games',
    ]) {
      expect(find.text(name), findsOneWidget, reason: name);
    }
    for (final note in [
      'Read & learn',
      'A B C · 1 2 3',
      'School photos',
      'Talk to the school',
      'Play and learn',
    ]) {
      expect(find.text(note), findsNothing, reason: note);
    }
    // Said once, by Today's Overview, and not again under the tile.
    expect(find.text('All done'), findsOneWidget);
    expect(find.text('Up to date'), findsOneWidget);
  });

  testWidgets('ends with the tiles: no Games banner and no Fees card', (
    tester,
  ) async {
    await _open(tester);

    expect(find.byType(ArtBanner), findsNothing);
    expect(find.text('Nothing outstanding'), findsNothing);
  });

  testWidgets('has no Games tile while the publisher has games off', (
    tester,
  ) async {
    await _open(tester, games: false);

    expect(find.text('Games'), findsNothing);
    expect(find.text('Chat'), findsOneWidget);
  });

  for (final width in [320.0, 360.0]) {
    testWidgets('the tiles fit a ${width.toInt()} wide phone', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await _open(tester, size: Size(width, 1600));

      expect(find.text('Games'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
