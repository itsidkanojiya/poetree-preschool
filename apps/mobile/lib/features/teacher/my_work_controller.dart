import 'dart:async';

import 'package:dio/dio.dart';
import 'package:geolocator/geolocator.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';

import '../../core/api/api_service.dart';

/// Where the phone was at one moment.
class PhonePlace {
  const PhonePlace({
    required this.latitude,
    required this.longitude,
    required this.accuracyMetres,
    required this.faked,
  });

  final double latitude;
  final double longitude;
  final double accuracyMetres;

  /// The phone says an app is making its location up. The school decides what
  /// to make of it.
  final bool faked;
}

/// Why there is no location, in words the teacher can act on.
class LocationProblem implements Exception {
  const LocationProblem(this.message);
  final String message;
}

/// The phone's location, behind an interface so it can be tested without one.
abstract class PhoneLocation {
  /// Whether the phone has already been told yes.
  Future<bool> hasPermission();

  /// One reading, asking for permission first if it has to.
  Future<PhonePlace> now();
}

/// Read once, when asked, with the app open. Never in the background.
class GpsLocation implements PhoneLocation {
  const GpsLocation();

  static bool _allowed(LocationPermission permission) =>
      permission == LocationPermission.whileInUse ||
      permission == LocationPermission.always;

  @override
  Future<bool> hasPermission() async =>
      _allowed(await Geolocator.checkPermission());

  static const _patience = Duration(seconds: 25);

  /// Android offers Google's Location Accuracy first, and reports "No thanks"
  /// as if location were off. If it is still on, the phone's own GPS will do.
  static Future<Position> _read() async {
    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.best,
          timeLimit: _patience,
        ),
      );
    } on LocationServiceDisabledException {
      if (!await Geolocator.isLocationServiceEnabled()) rethrow;
      return Geolocator.getCurrentPosition(
        locationSettings: AndroidSettings(
          accuracy: LocationAccuracy.best,
          forceLocationManager: true,
          timeLimit: _patience,
        ),
      );
    }
  }

  @override
  Future<PhonePlace> now() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw const LocationProblem(
        'Location is off on this phone. Turn it on and try again.',
      );
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (!_allowed(permission)) {
      throw const LocationProblem(
        'Checking in needs your location. Allow it for Poetree Kids in your '
        'phone’s settings, or ask the office to mark you in.',
      );
    }
    try {
      final place = await _read();
      return PhonePlace(
        latitude: place.latitude,
        longitude: place.longitude,
        accuracyMetres: place.accuracy,
        faked: place.isMocked,
      );
    } on TimeoutException {
      throw const LocationProblem(
        'Your phone could not find itself. Step outside or near a window and '
        'try again.',
      );
    } on LocationServiceDisabledException {
      throw const LocationProblem(
        'Location is off on this phone. Turn it on and try again.',
      );
    }
  }
}

/// One day, as the school counts it.
class WorkDay {
  WorkDay.fromJson(Map<String, dynamic> json)
    : date = DateTime.parse(json['date'] as String),
      status = json['status'] as String,
      late = json['late'] as bool? ?? false,
      leftEarly = json['leftEarly'] as bool? ?? false,
      halfDayLeave = json['halfDayLeave'] as bool? ?? false,
      leaveType = json['leaveType'] as String?,
      holiday = json['holiday'] as String?,
      firstIn = _time(json['firstInAt']),
      lastOut = _time(json['lastOutAt']),
      officeNote = json['officeNote'] as String?;

  final DateTime date;
  final String status;
  final bool late;
  final bool leftEarly;
  final bool halfDayLeave;
  final String? leaveType;
  final String? holiday;
  final DateTime? firstIn;
  final DateTime? lastOut;
  final String? officeNote;

  static DateTime? _time(Object? value) =>
      value is String ? DateTime.parse(value).toLocal() : null;

  /// The day in a word or two.
  String get label => switch (status) {
    'PRESENT' => 'Present',
    'HALF_DAY' => 'Half day',
    'ABSENT' => 'Absent',
    'ON_LEAVE' => leaveType ?? 'On leave',
    'MISSING_CHECK_OUT' => 'No check-out',
    'NOT_YET' => 'Not checked in yet',
    'HOLIDAY' => holiday ?? 'Holiday',
    'WEEKLY_OFF' => 'Weekly off',
    _ => '',
  };
}

class LeaveBalance {
  LeaveBalance.fromJson(Map<String, dynamic> json)
    : typeId = json['leaveTypeId'] as String,
      name = json['name'] as String,
      allowance = json['allowance'] as num?,
      remaining = json['remaining'] as num?;

  final String typeId;
  final String name;
  final num? allowance;
  final num? remaining;

  String get label => allowance == null
      ? 'No yearly limit'
      : '${_plain(remaining ?? 0)} of ${_plain(allowance!)} days left';
}

class LeaveRequest {
  LeaveRequest.fromJson(Map<String, dynamic> json)
    : id = json['id'] as String,
      type = (json['leaveType'] as Map<String, dynamic>)['name'] as String,
      start = DateTime.parse(json['startDate'] as String),
      end = DateTime.parse(json['endDate'] as String),
      days = json['days'] as num,
      reason = json['reason'] as String? ?? '',
      status = json['status'] as String,
      decidedBy = json['decidedBy'] as String?,
      decisionNote = json['decisionNote'] as String?;

  final String id;
  final String type;
  final DateTime start;
  final DateTime end;
  final num days;
  final String reason;
  final String status;
  final String? decidedBy;
  final String? decisionNote;

  bool canCancel(DateTime today) =>
      status == 'PENDING' ||
      (status == 'APPROVED' &&
          start.isAfter(DateTime(today.year, today.month, today.day)));

  String get when {
    final day = DateFormat('d MMM');
    final dates = start == end
        ? day.format(start)
        : '${day.format(start)} to ${day.format(end)}';
    final length = days == 0.5
        ? 'half a day'
        : '${_plain(days)} working ${days == 1 ? 'day' : 'days'}';
    return '$dates, $length';
  }
}

/// A teacher asking for a day to be put right, and the school's answer.
class DayCorrection {
  DayCorrection.fromJson(Map<String, dynamic> json)
    : date = DateTime.parse(json['date'] as String),
      status = json['status'] as String,
      decisionNote = json['decisionNote'] as String?;

  final DateTime date;
  final String status;
  final String? decisionNote;
}

/// 9.5 as "9.5", 12.0 as "12".
String _plain(num value) =>
    value == value.roundToDouble() ? value.toStringAsFixed(0) : '$value';

/// A teacher's own attendance and leave.
class MyWorkController extends GetxController {
  MyWorkController({
    this.phone = const GpsLocation(),
    DateTime Function()? today,
  }) : today = today ?? DateTime.now;

  final PhoneLocation phone;
  final DateTime Function() today;

  final isLoading = true.obs;
  final error = RxnString();

  /// False until the school has set its place and hours.
  final ready = true.obs;
  final day = Rxn<WorkDay>();

  /// What the button does next: IN or OUT.
  final next = 'IN'.obs;
  final isChecking = false.obs;

  /// What the last press came to, and whether it worked.
  final outcome = Rxn<({bool ok, String text})>();

  late final Rx<DateTime> month = _firstOfMonth(today()).obs;
  final days = <WorkDay>[].obs;
  final totals = <String, num>{}.obs;
  final corrections = <DayCorrection>[].obs;

  final balances = <LeaveBalance>[].obs;
  final requests = <LeaveRequest>[].obs;

  static DateTime _firstOfMonth(DateTime day) => DateTime(day.year, day.month);

  bool get isThisMonth => month.value == _firstOfMonth(today());

  @override
  void onInit() {
    super.onInit();
    unawaited(load());
  }

  Future<void> load() async {
    error.value = null;
    try {
      await Future.wait([_loadToday(), _loadMonth(), _loadLeave()]);
    } on DioException catch (e) {
      error.value = _messageFor(e, 'Check your connection and try again.');
    } finally {
      isLoading.value = false;
    }
  }

  Future<void> _loadToday() async {
    final data = await api.get<Map<String, dynamic>>('/my-work/today');
    final own = data['day'];
    ready.value = data['ready'] as bool? ?? false;
    next.value = data['next'] as String? ?? 'IN';
    day.value = own is Map<String, dynamic> ? WorkDay.fromJson(own) : null;
  }

  Future<void> _loadMonth() async {
    final asked = month.value;
    final [data, answers] = await Future.wait([
      api.get<Map<String, dynamic>>(
        '/my-work/attendance',
        query: {'month': DateFormat('yyyy-MM').format(asked)},
      ),
      api.get<Map<String, dynamic>>('/my-work/corrections'),
    ]);
    // They moved to another month while this one was on its way.
    if (asked != month.value) return;
    final now = today();
    days.value = _maps(data['days'])
        .map(WorkDay.fromJson)
        .where((d) => d.status != 'NONE' && !d.date.isAfter(now))
        .toList()
        .reversed
        .toList();
    totals.value = (data['totals'] as Map<String, dynamic>).map(
      (key, value) => MapEntry(key, value as num),
    );
    corrections.value = _maps(
      answers['items'],
    ).map(DayCorrection.fromJson).toList();
  }

  Future<void> _loadLeave() async {
    final data = await api.get<Map<String, dynamic>>('/my-work/leave');
    balances.value = _maps(
      data['balances'],
    ).map(LeaveBalance.fromJson).toList();
    requests.value = _maps(
      data['requests'],
    ).map(LeaveRequest.fromJson).toList();
  }

  static Iterable<Map<String, dynamic>> _maps(Object? list) =>
      (list as List<dynamic>? ?? const []).whereType<Map<String, dynamic>>();

  /// The newest answer about a day, if they asked about it.
  DayCorrection? correctionFor(DateTime date) =>
      corrections.firstWhereOrNull((c) => c.date == date);

  Future<void> moveMonth(int by) async {
    month.value = DateTime(month.value.year, month.value.month + by);
    days.clear();
    totals.clear();
    try {
      await _loadMonth();
    } on DioException catch (e) {
      error.value = _messageFor(e, 'Could not load that month.');
    }
  }

  /// Reads the phone's location once and sends it with the check.
  Future<void> check() async {
    if (isChecking.value) return;
    isChecking.value = true;
    outcome.value = null;
    try {
      final place = await phone.now();
      final data = await api.post<Map<String, dynamic>>(
        '/my-work/punch',
        body: {
          'kind': next.value,
          'latitude': place.latitude,
          'longitude': place.longitude,
          'accuracyMetres': place.accuracyMetres,
          'mockLocation': place.faked,
        },
      );
      outcome.value = (
        ok: data['accepted'] as bool,
        text: data['message'] as String,
      );
    } on LocationProblem catch (e) {
      outcome.value = (ok: false, text: e.message);
    } on DioException catch (e) {
      outcome.value = (
        ok: false,
        text: _messageFor(
          e,
          'That did not reach the school. Check your connection and try again.',
        ),
      );
    } on Exception {
      // Whatever else the phone's location service can throw.
      outcome.value = (
        ok: false,
        text: 'Your phone could not read its location. Try again.',
      );
    } finally {
      isChecking.value = false;
    }
    // Refused or lost on the way, what the server holds is what to show.
    await load();
  }

  /// Each of these returns null when it worked, or what to tell the teacher.
  Future<String?> askCorrection(DateTime date, String mark, String reason) =>
      _send('/my-work/corrections', {
        'date': _day(date),
        'mark': mark,
        'reason': reason,
      });

  Future<String?> askLeave({
    required String typeId,
    required DateTime start,
    required DateTime end,
    required bool halfDay,
    required String reason,
  }) => _send('/my-work/leave', {
    'leaveTypeId': typeId,
    'startDate': _day(start),
    'endDate': _day(end),
    'isHalfDay': halfDay,
    'reason': reason,
  });

  Future<String?> cancelLeave(String id) =>
      _send('/my-work/leave/$id/cancel', null);

  static String _day(DateTime date) => DateFormat('yyyy-MM-dd').format(date);

  Future<String?> _send(String path, Object? body) async {
    try {
      await api.post<Map<String, dynamic>>(path, body: body);
    } on DioException catch (e) {
      return _messageFor(e, 'Could not send that. Try again.');
    }
    await load();
    return null;
  }

  static String _messageFor(DioException e, String fallback) {
    final data = e.response?.data;
    if (data is Map && data['error'] is Map) {
      return (data['error'] as Map)['message']?.toString() ?? fallback;
    }
    return fallback;
  }
}
