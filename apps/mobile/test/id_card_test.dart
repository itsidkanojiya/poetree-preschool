import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/core/widgets/authed_image.dart';
import 'package:poetree_school/features/parent/id_card_view.dart';

/// The ID card in the app: the child's photograph and the school's logo are
/// fetched from the paths the API gives, without doubling /api/v1.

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

/// One white pixel.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
);

class _Api implements HttpClientAdapter {
  _Api([this.extra = const {}]);

  /// Fields that differ from the card below, for one test.
  final Map<String, Object?> extra;
  final asked = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    asked.add(options.path);
    if (options.path.startsWith('/files/')) {
      return ResponseBody.fromBytes(
        _png,
        200,
        headers: {
          Headers.contentTypeHeader: ['image/png'],
        },
      );
    }
    final card = options.path == '/me/children/s1/id-card';
    return ResponseBody.fromString(
      jsonEncode(
        card
            ? {
                'layout': 'CLASSIC',
                'schoolName': 'Sunrise Preschool',
                'schoolLogoUrl': '/api/v1/files/logo1',
                'primaryColor': '#16307C',
                'name': 'Aarav Shah',
                'admissionNo': 'A1',
                'photoUrl': '/api/v1/files/photo1',
                ...extra,
              }
            : {
                'error': {'code': 'X', 'message': 'Not found'},
              },
      ),
      card ? 200 : 404,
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

  testWidgets('shows the child’s photograph and the school’s logo', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(420, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = _Api();
    Get.put<ApiService>(
      ApiService()
        ..client = ApiClient(_NoTokens(), dio: Dio()..httpClientAdapter = api),
    );
    Get.put(IdCardController(studentId: 's1', childName: 'Aarav'));

    await tester.pumpWidget(const GetMaterialApp(home: IdCardView()));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(api.asked, contains('/files/photo1'));
    expect(api.asked, contains('/files/logo1'));
    // Never the doubled path that answered 404 and showed "Tap to retry".
    expect(api.asked.where((path) => path.contains('/api/v1')), isEmpty);
    expect(find.text('Tap to retry'), findsNothing);
  });

  for (final layout in ['CLASSIC', 'BANNER', 'FRONT_BACK']) {
    testWidgets(
      '$layout shows the GR number, and no admission number when not ticked',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(420, 1600));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        Get.put<ApiService>(
          ApiService()
            ..client = ApiClient(
              _NoTokens(),
              dio: Dio()
                ..httpClientAdapter = _Api({
                  'layout': layout,
                  'admissionNo': null,
                  'grNo': 'GR-9',
                  'classroom': 'Jr.KG A',
                  'batch': '2026-27',
                  'dateOfBirth': '04/02/2022',
                  'guardianPhone': '+919820000201',
                  'address': '7 Rose Villa, Pune',
                }),
            ),
        );
        Get.put(IdCardController(studentId: 's1', childName: 'Aarav'));

        await tester.pumpWidget(const GetMaterialApp(home: IdCardView()));
        for (var i = 0; i < 12; i++) {
          await tester.pump(const Duration(milliseconds: 50));
        }

        expect(find.textContaining('GR-9'), findsWidgets);
        expect(find.textContaining('A1'), findsNothing);
        expect(find.text('—'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('$layout shows the principal’s signature when printed', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 1600));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final api = _Api({
        'layout': layout,
        'signatureUrl': '/api/v1/files/sign1',
        'principalName': 'Mrs Rao',
      });
      Get.put<ApiService>(
        ApiService()
          ..client = ApiClient(
            _NoTokens(),
            dio: Dio()..httpClientAdapter = api,
          ),
      );
      Get.put(IdCardController(studentId: 's1', childName: 'Aarav'));

      await tester.pumpWidget(const GetMaterialApp(home: IdCardView()));
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }

      // The image is cached by path once fetched, so look for the widget.
      expect(
        find.byWidgetPredicate(
          (w) => w is AuthedImage && w.path == '/files/sign1',
        ),
        findsOneWidget,
      );
      expect(find.text('Mrs Rao, Principal'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  for (final layout in ['CLASSIC', 'BANNER', 'FRONT_BACK']) {
    testWidgets('$layout shows the issued card’s number and date', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(420, 1600));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      Get.put<ApiService>(
        ApiService()
          ..client = ApiClient(
            _NoTokens(),
            dio: Dio()
              ..httpClientAdapter = _Api({
                'layout': layout,
                'cardNo': 'IDC-0042',
                'validUntil': '30/04/2027',
              }),
          ),
      );
      Get.put(IdCardController(studentId: 's1', childName: 'Aarav'));

      await tester.pumpWidget(const GetMaterialApp(home: IdCardView()));
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }

      expect(find.textContaining('IDC-0042'), findsOneWidget);
      expect(find.textContaining('30/04/2027'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('no signature printed: no signature asked for', (tester) async {
    await tester.binding.setSurfaceSize(const Size(420, 1600));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = _Api({'layout': 'CLASSIC'});
    Get.put<ApiService>(
      ApiService()
        ..client = ApiClient(_NoTokens(), dio: Dio()..httpClientAdapter = api),
    );
    Get.put(IdCardController(studentId: 's1', childName: 'Aarav'));

    await tester.pumpWidget(const GetMaterialApp(home: IdCardView()));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(api.asked.where((path) => path.contains('sign')), isEmpty);
    expect(find.textContaining('Principal'), findsNothing);
  });
}
