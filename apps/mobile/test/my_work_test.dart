import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:get/get.dart';
import 'package:poetree_school/core/api/api_client.dart';
import 'package:poetree_school/core/api/api_service.dart';
import 'package:poetree_school/core/theme/app_theme.dart';
import 'package:poetree_school/features/teacher/my_work_controller.dart';
import 'package:poetree_school/features/teacher/my_work_view.dart';

/// A teacher's own attendance and leave: checking in with the phone's
/// location, read once and only when they press the button.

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

class _Phone implements PhoneLocation {
  _Phone({this.asked = true, this.problem});

  bool asked;
  final String? problem;
  int readings = 0;

  @override
  Future<bool> hasPermission() async => asked;

  @override
  Future<PhonePlace> now() async {
    readings += 1;
    if (problem != null) throw LocationProblem(problem!);
    return const PhonePlace(
      latitude: 18.5204,
      longitude: 73.8567,
      accuracyMetres: 12,
      faked: false,
    );
  }
}

/// An Android phone whose owner said "No thanks" to Google's Location Accuracy.
class _NoGoogleAccuracy extends GeolocatorPlatform {
  _NoGoogleAccuracy({this.on = true});

  /// Whether location itself is on by the time the phone answers.
  final bool on;
  int asked = 0;

  @override
  Future<bool> isLocationServiceEnabled() async => asked == 0 || on;

  @override
  Future<LocationPermission> checkPermission() async =>
      LocationPermission.whileInUse;

  @override
  Future<Position> getCurrentPosition({
    LocationSettings? locationSettings,
  }) async {
    asked += 1;
    final gpsAlone =
        locationSettings is AndroidSettings &&
        locationSettings.forceLocationManager;
    if (!gpsAlone) throw const LocationServiceDisabledException();
    return Position(
      latitude: 18.5204,
      longitude: 73.8567,
      timestamp: DateTime(2026, 12, 23),
      accuracy: 20,
      altitude: 0,
      altitudeAccuracy: 0,
      heading: 0,
      headingAccuracy: 0,
      speed: 0,
      speedAccuracy: 0,
    );
  }
}

class _Api implements HttpClientAdapter {
  _Api({this.ready = true, this.tooFar = false, this.down = false});

  final bool ready;

  /// The server answers nothing but errors.
  final bool down;
  final bool tooFar;
  final sent = <(String, String, Object?)>[];
  bool checkedIn = false;

  static Map<String, dynamic> _day(String date, String status) => {
    'date': date,
    'status': status,
    'late': false,
    'leftEarly': false,
    'halfDayLeave': false,
    'leaveType': null,
    'holiday': null,
    'firstInAt': null,
    'lastOutAt': null,
    'workedMinutes': 0,
    'officeNote': null,
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    sent.add((options.method, options.path, options.data));
    Object? answer;
    switch ((options.method, options.path)) {
      case ('GET', '/my-work/today'):
        answer = {
          'ready': ready,
          'settings': null,
          'day': ready
              ? _day('2026-12-15', checkedIn ? 'PRESENT' : 'NOT_YET')
              : null,
          'next': checkedIn ? 'OUT' : 'IN',
        };
      case ('POST', '/my-work/punch'):
        if (!tooFar) checkedIn = true;
        answer = {
          'accepted': !tooFar,
          'reason': tooFar ? 'TOO_FAR' : null,
          'message': tooFar
              ? 'You are 1.1 km from school. Check in within 200 m of it.'
              : 'Checked in.',
          'distanceMetres': tooFar ? 1112 : 8,
        };
      case ('GET', '/my-work/attendance'):
        answer = {
          'month': options.queryParameters['month'],
          'days': [
            _day('2026-12-14', 'ABSENT'),
            _day('2026-12-15', 'NOT_YET'),
            _day('2026-12-16', 'NONE'),
          ],
          'totals': {
            'present': 0.5,
            'absent': 1,
            'leave': 0,
            'late': 0,
            'missingCheckOut': 0,
          },
        };
      case ('GET', '/my-work/corrections'):
        answer = {'items': <Object>[]};
      case ('POST', '/my-work/corrections'):
        answer = {'id': 'c1'};
      case ('GET', '/my-work/leave'):
        answer = {
          'ready': true,
          'balances': [
            {
              'leaveTypeId': 't1',
              'name': 'Casual leave',
              'paid': true,
              'allowance': 12,
              'used': 2,
              'pending': 0.5,
              'remaining': 9.5,
            },
            {
              'leaveTypeId': 't2',
              'name': 'Unpaid leave',
              'paid': false,
              'allowance': null,
              'used': 0,
              'pending': 0,
              'remaining': null,
            },
          ],
          'requests': [
            {
              'id': 'l1',
              'leaveType': {'id': 't1', 'name': 'Casual leave', 'paid': true},
              'startDate': '2026-12-21',
              'endDate': '2026-12-21',
              'days': 0.5,
              'isHalfDay': true,
              'reason': 'Dentist',
              'status': 'PENDING',
              'decidedBy': null,
              'decisionNote': null,
            },
          ],
        };
      case ('POST', '/my-work/leave/l1/cancel'):
        answer = {'id': 'l1'};
      default:
        answer = null;
    }
    if (down) answer = null;
    return ResponseBody.fromString(
      jsonEncode(
        answer ??
            {
              'error': {'code': 'X', 'message': 'Not here'},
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

_Api _install(_Api adapter) {
  Get.put<ApiService>(
    ApiService()
      ..client = ApiClient(
        _NoTokens(),
        dio: Dio()..httpClientAdapter = adapter,
      ),
  );
  return adapter;
}

Future<void> _open(
  WidgetTester tester,
  PhoneLocation phone, {
  ThemeData? theme,
  Size size = const Size(390, 844),
}) async {
  await tester.binding.setSurfaceSize(size);
  addTearDown(() => tester.binding.setSurfaceSize(null));
  Get.put(MyWorkController(phone: phone, today: () => DateTime(2026, 12, 15)));
  await tester.pumpWidget(
    GetMaterialApp(theme: theme ?? AppTheme.light, home: const MyWorkView()),
  );
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 14; i += 1) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

void main() {
  tearDown(Get.reset);

  test('uses the GPS alone when Google accuracy is turned down', () async {
    final before = GeolocatorPlatform.instance;
    addTearDown(() => GeolocatorPlatform.instance = before);
    GeolocatorPlatform.instance = _NoGoogleAccuracy();

    final place = await const GpsLocation().now();
    expect(place.accuracyMetres, 20);
  });

  test('says location is off only when it is', () async {
    final before = GeolocatorPlatform.instance;
    addTearDown(() => GeolocatorPlatform.instance = before);
    final phone = _NoGoogleAccuracy(on: false);
    GeolocatorPlatform.instance = phone;

    await expectLater(
      const GpsLocation().now(),
      throwsA(
        isA<LocationProblem>().having(
          (p) => p.message,
          'message',
          contains('Location is off'),
        ),
      ),
    );
    expect(phone.asked, 1);
  });

  testWidgets('checks in with one reading, then offers to check out', (
    tester,
  ) async {
    final api = _install(_Api());
    final phone = _Phone();
    await _open(tester, phone);
    expect(phone.readings, 0, reason: 'opening the page reads no location');

    await tester.tap(find.text('Check in'));
    await _settle(tester);

    expect(phone.readings, 1);
    final punch = api.sent.firstWhere((s) => s.$2 == '/my-work/punch');
    expect(punch.$3, {
      'kind': 'IN',
      'latitude': 18.5204,
      'longitude': 73.8567,
      'accuracyMetres': 12.0,
      'mockLocation': false,
    });
    expect(find.text('Checked in.'), findsOneWidget);
    expect(find.text('Check out'), findsOneWidget);
  });

  testWidgets('says what is recorded before the phone first asks', (
    tester,
  ) async {
    _install(_Api());
    final phone = _Phone(asked: false);
    await _open(tester, phone);

    await tester.tap(find.text('Check in'));
    await _settle(tester);
    expect(find.text('Your location, and why'), findsOneWidget);
    expect(phone.readings, 0);

    await tester.tap(find.text('Not now'));
    await _settle(tester);
    expect(phone.readings, 0);

    await tester.tap(find.text('Check in'));
    await _settle(tester);
    await tester.tap(find.text('Continue'));
    await _settle(tester);
    expect(phone.readings, 1);
  });

  testWidgets('says how far away they are when turned away', (tester) async {
    _install(_Api(tooFar: true));
    await _open(tester, _Phone());
    await tester.tap(find.text('Check in'));
    await _settle(tester);

    expect(find.textContaining('1.1 km from school'), findsOneWidget);
    expect(find.text('Check in'), findsOneWidget);
  });

  testWidgets('says what to do when the phone gives no location', (
    tester,
  ) async {
    final api = _install(_Api());
    await _open(tester, _Phone(problem: 'Turn on location and try again.'));
    await tester.tap(find.text('Check in'));
    await _settle(tester);

    expect(find.text('Turn on location and try again.'), findsOneWidget);
    expect(api.sent.where((s) => s.$2 == '/my-work/punch'), isEmpty);
  });

  testWidgets('says so when the school cannot be reached', (tester) async {
    _install(_Api(down: true));
    await _open(tester, _Phone());
    expect(find.text('Could not load'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('has no button until the school has set its place', (
    tester,
  ) async {
    _install(_Api(ready: false));
    await _open(tester, _Phone());
    expect(find.text('Check in'), findsNothing);
    expect(find.textContaining('has not set up'), findsOneWidget);
  });

  testWidgets('asks for a day to be put right', (tester) async {
    final api = _install(_Api());
    await _open(tester, _Phone());

    // The future is not listed.
    expect(find.text('Wed 16'), findsNothing);
    await tester.ensureVisible(find.text('Mon 14'));
    await tester.tap(find.text('Mon 14'));
    await _settle(tester);
    await tester.enterText(find.byType(TextField), 'Forgot to check in');
    await tester.tap(find.text('Send'));
    await _settle(tester);

    final asked = api.sent.firstWhere(
      (s) => s.$1 == 'POST' && s.$2 == '/my-work/corrections',
    );
    expect(asked.$3, {
      'date': '2026-12-14',
      'mark': 'PRESENT',
      'reason': 'Forgot to check in',
    });
  });

  testWidgets('shows leave left and takes a waiting request back', (
    tester,
  ) async {
    final api = _install(_Api());
    await _open(tester, _Phone());
    await tester.tap(find.text('Leave'));
    await _settle(tester);

    expect(find.text('9.5 of 12 days left'), findsOneWidget);
    expect(find.text('No yearly limit'), findsOneWidget);
    expect(find.text('Waiting'), findsOneWidget);

    await tester.ensureVisible(find.text('Cancel this leave'));
    await tester.tap(find.text('Cancel this leave'));
    await _settle(tester);
    await tester.tap(find.text('Yes, cancel it'));
    await _settle(tester);
    expect(api.sent.map((s) => s.$2), contains('/my-work/leave/l1/cancel'));
  });

  testWidgets('fits a small phone in dark mode with large text', (
    tester,
  ) async {
    _install(_Api());
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await _open(
      tester,
      _Phone(),
      theme: AppTheme.dark,
      size: const Size(320, 640),
    );
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('Leave'));
    await _settle(tester);
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('Ask for leave'));
    await _settle(tester);
    expect(tester.takeException(), isNull);
  });
}
