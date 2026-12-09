import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/features/animation/film_controllers.dart';
import 'package:poetree_school/features/animation/film_player_view.dart';
import 'package:poetree_school/features/animation/film_videos_view.dart';

/// 2D & 3D Animation: a video in a subject's list opens its chapter — the
/// video, then the pages, then the activities — the same screen Subjects
/// opens, not the player alone.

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
  final sent = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    sent.add(options.path);
    final Object? answer = switch (options.path) {
      '/catalogue/children/s1/films' => [
        {
          'id': 'b1',
          'name': 'EVS Book 1',
          'films': [
            {
              'id': 'c1',
              'name': 'Shapes',
              'animation': {
                'videoId': 'aaaaaaaaaaa',
                'url': 'https://youtu.be/a',
              },
              'pdf': {
                'url': '/api/v1/catalogue/children/s1/chapters/c1/pdf',
                'sizeBytes': 1000,
                'version': 'v1',
              },
              // Watched already, so the chapter opens without the player.
              'isWatched': true,
            },
          ],
        },
      ],
      '/progress/activities' => [
        {
          'id': 'a1',
          'code': 'A1',
          'title': 'Circles',
          'type': 'MATCHING',
          'skill': {'name': 'Shapes'},
          'book': {'id': 'b1', 'name': 'EVS Book 1'},
          'chapter': {'id': 'c1', 'name': 'Shapes'},
          'completedByChild': false,
          'contentJson': {
            'kind': 'MATCHING',
            'items': [
              {
                'prompt': {'say': 'Find the circle.'},
                'options': ['🔺', '⭕'],
                'answer': 1,
              },
            ],
          },
        },
      ],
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

void main() {
  tearDown(Get.reset);

  testWidgets('a video opens its chapter: the video, its pages, activities', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(400, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    // No YouTube page in a test: the player draws an empty frame instead.
    FilmPlayerView.useWebView = false;
    addTearDown(() => FilmPlayerView.useWebView = true);

    final api = _Api();
    Get.put<ApiService>(
      ApiService()
        ..client = ApiClient(_NoTokens(), dio: Dio()..httpClientAdapter = api),
    );
    Get.put(
      FilmVideosController(
        studentId: 's1',
        subjectId: 'evs',
        subjectName: 'EVS',
      ),
    );

    await tester.pumpWidget(const GetMaterialApp(home: FilmVideosView()));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    // The list asks for the chapters' activities too, for the chapter screen.
    expect(api.sent, contains('/progress/activities'));

    await tester.tap(find.text('Shapes'));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    // The chapter opens on its video, with the rest right under it.
    expect(find.byType(FilmPlayerView), findsOneWidget);
    expect(find.text('Video watched'), findsOneWidget);
    expect(find.text('Read the pages'), findsOneWidget);
    expect(find.text('Circles'), findsOneWidget);
  });
}
