import 'dart:async';

import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:get/get.dart';

import '../../features/auth/auth_controller.dart';
import '../../features/messages/chats.dart';
import '../../features/messages/family_messages.dart';
import '../../features/parent/children_controller.dart';
import '../../features/parent/child_controller.dart';
import '../../features/parent/parent_home_view.dart'
    show ParentPage, openParentPage;
import '../api/api_service.dart';
import '../routes/app_pages.dart';

/// Push notifications.
///
/// The durable message is the Notification row the API already writes; a push
/// is only the tap on the shoulder. Everything here is therefore best-effort:
/// no failure in this file may stop the app working, because an app that will
/// not open is a far worse outcome than a missed notification.
class PushService extends GetxService {
  bool _started = false;

  /// Completes once the app's first screen is up. Start-up, push included,
  /// runs behind the splash, so the notification that launched the app can be
  /// read before there is anywhere to open it.
  final _appShown = Completer<void>();

  /// Called by the app when its first screen is on.
  void appShown() {
    if (!_appShown.isCompleted) _appShown.complete();
  }

  /// Registers this device and starts listening.
  ///
  /// Called after sign-in rather than at startup: the token belongs to a user,
  /// and registering before we know who they are would attach a parent's phone
  /// to nobody.
  Future<void> start() async {
    if (_started) return;

    try {
      await Firebase.initializeApp();
    } on Object catch (error) {
      // A build without google-services.json - every developer build, and any
      // school whose Firebase project is not set up yet. The app is fully
      // usable without push, so this is a log line and not a failure.
      debugPrint('Push disabled: Firebase did not initialise ($error)');
      return;
    }

    _started = true;

    final messaging = FirebaseMessaging.instance;

    try {
      // Android 13+ and every iOS version need this. A refusal is a legitimate
      // answer, not an error.
      await messaging.requestPermission();

      final token = await messaging.getToken();
      if (token != null) await _register(token);

      // FCM rotates tokens without saying which one it replaced, which is why
      // the API's registration endpoint is idempotent and why this re-registers
      // rather than trying to update in place.
      messaging.onTokenRefresh.listen((refreshed) {
        unawaited(_register(refreshed));
      });

      FirebaseMessaging.onMessageOpenedApp.listen(
        (message) => unawaited(_openFrom(message)),
      );

      // A notification that launched the app from cold, opened once the app
      // is past its splash.
      final initial = await messaging.getInitialMessage();
      if (initial != null) {
        unawaited(_appShown.future.then((_) => _openFrom(initial)));
      }
    } on Object catch (error) {
      debugPrint('Push setup failed, continuing without it: $error');
    }
  }

  /// Revokes this device on sign-out, so a shared or handed-on phone stops
  /// receiving another family's notifications.
  Future<void> stop() async {
    if (!_started) return;

    try {
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) {
        await api.delete('/notifications/devices', body: {'token': token});
      }
      await FirebaseMessaging.instance.deleteToken();
    } on Object catch (error) {
      debugPrint('Could not revoke the push token: $error');
    }
  }

  /// Discards this phone's push token once the account itself is deleted.
  ///
  /// Unlike [stop] there is nothing to revoke on the server — the account took
  /// its devices with it, and the session that could have asked is gone — so
  /// only the token on the phone is left.
  Future<void> forget() async {
    if (!_started) return;

    try {
      await FirebaseMessaging.instance.deleteToken();
    } on Object catch (error) {
      debugPrint('Could not discard the push token: $error');
    }
  }

  Future<void> _register(String token) async {
    try {
      await api.post<dynamic>(
        '/notifications/devices',
        body: {'token': token, 'platform': 'ANDROID'},
      );
    } on DioException catch (error) {
      // Worth a log and nothing more: the inbox in the app still shows every
      // message whether or not the push channel is working.
      debugPrint('Device registration failed: ${error.message}');
    }
  }

  /// Sends the user where the notification points.
  ///
  /// The API puts the entity in the data payload precisely so the body never
  /// has to - a push about a child appears on a lock screen, and no child's
  /// name or detail belongs there.
  Future<void> _openFrom(RemoteMessage message) async {
    final entity = message.data['entityType']?.toString();

    // A teacher's phone has no parent screens to open, so the same notification
    // type has to land somewhere different for them.
    final isTeacher = Get.find<AuthController>().user.value?.isTeacher ?? false;

    if (isTeacher) {
      final route = switch (entity) {
        'AttendanceSession' || 'AttendanceRecord' => AppRoutes.register,
        'ChatConversation' => AppRoutes.chats,
        _ => AppRoutes.teacher,
      };
      if (Get.currentRoute != route) unawaited(Get.toNamed<void>(route));
      return;
    }

    // Parents land on the home tab and the page the notification is about
    // opens over it, so Back from it is the home page rather than nowhere.
    // Opening the home page alone for a fee reminder wastes the tap the
    // notification just earned.
    final page = switch (entity) {
      'AttendanceSession' || 'AttendanceRecord' => ParentPage.attendance,
      'Homework' || 'HomeworkSubmission' => ParentPage.homework,
      'Payment' || 'FeeInvoice' => ParentPage.fees,
      'Notice' => ParentPage.notices,
      'ReportCard' => ParentPage.reportCards,
      'CertificateAward' => ParentPage.certificates,
      _ => null,
    };

    if (Get.isRegistered<ChildrenController>()) {
      final children = Get.find<ChildrenController>();
      children.tab.value = ChildrenController.homeTab;
      // About one child: open it for that child, not whichever was showing —
      // a family with two must never see one's fees under the other's name.
      final studentId = message.data['studentId']?.toString();
      if (studentId != null && studentId.isNotEmpty) children.select(studentId);
    }

    // A message from the school is shown as the banner on the child's home,
    // so the home only needs to have it.
    if (entity == 'FamilyMessage' &&
        Get.isRegistered<FamilyMessagesController>()) {
      unawaited(Get.find<FamilyMessagesController>().load());
    }

    if (Get.currentRoute != AppRoutes.parent) {
      await Get.toNamed<void>(AppRoutes.parent);
    }

    // A chat someone wrote: the list, with the new message at the top.
    if (entity == 'ChatConversation') {
      if (Get.isRegistered<ChatsController>()) {
        unawaited(Get.find<ChatsController>().load());
      }
      unawaited(Get.toNamed<void>(AppRoutes.chats));
    }

    if (page != null && Get.isRegistered<ChildController>()) {
      // A fee reminder opens the installment it is about.
      openParentPage(
        page,
        invoiceId: entity == 'FeeInvoice'
            ? message.data['entityId']?.toString()
            : null,
      );
    }
  }
}
