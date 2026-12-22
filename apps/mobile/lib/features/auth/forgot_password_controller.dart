import 'package:dio/dio.dart';
import 'package:get/get.dart';

import '../../core/api/api_service.dart';
import '../../core/config/branding.dart';

/// Setting a new password after forgetting the old one.
///
/// A code goes to the email address already on the account, so this screen
/// never asks where to send it — and never says what the address is beyond
/// enough to recognise. An account with no address is told to ask the office,
/// which is what the API answers.
class ForgotPasswordController extends GetxController {
  String get _school => BrandingService.current.code ?? '';

  final isBusy = false.obs;
  final errorMessage = RxnString();

  /// Null until a code has gone out; the screen shows its second step then.
  final challengeId = RxnString();
  final sentTo = RxnString();
  final codeLength = 6.obs;
  final delivered = true.obs;

  final isDone = false.obs;

  /// Step one. The School ID the app already holds disambiguates a number
  /// that signs in at more than one school, so it is always sent.
  Future<void> sendCode(String identifier) async {
    if (identifier.trim().isEmpty) {
      errorMessage.value = 'Enter the number or email you sign in with.';
      return;
    }

    isBusy.value = true;
    errorMessage.value = null;
    try {
      final data = await api.post<Map<String, dynamic>>(
        '/public/password-reset/start',
        body: {
          'identifier': identifier.trim(),
          if (_school.isNotEmpty) 'schoolCode': _school,
        },
      );
      challengeId.value = data['challengeId']?.toString();
      sentTo.value = data['sentTo']?.toString();
      codeLength.value = (data['codeLength'] as num?)?.toInt() ?? 6;
      delivered.value = data['delivered'] != false;
    } on DioException catch (e) {
      errorMessage.value = _messageFor(e);
    } finally {
      isBusy.value = false;
    }
  }

  /// Step two: the code typed back, and the new password with it.
  Future<void> setNewPassword({
    required String identifier,
    required String code,
    required String password,
    required String confirmPassword,
  }) async {
    if (password != confirmPassword) {
      errorMessage.value = 'The two passwords do not match.';
      return;
    }

    isBusy.value = true;
    errorMessage.value = null;
    try {
      await api.post<dynamic>(
        '/public/password-reset/complete',
        body: {
          'identifier': identifier.trim(),
          if (_school.isNotEmpty) 'schoolCode': _school,
          'challengeId': challengeId.value,
          'code': code.trim(),
          'password': password,
          'confirmPassword': confirmPassword,
        },
      );
      isDone.value = true;
    } on DioException catch (e) {
      errorMessage.value = _messageFor(e);
    } finally {
      isBusy.value = false;
    }
  }

  /// What the server said, in the words it sent, or a plain fallback.
  ///
  /// The API answers this flow with one sentence per refusal — no account,
  /// no email on it, a wrong code — and each is written for the person
  /// reading it, so it is shown as it came.
  static String _messageFor(DioException e) {
    final data = e.response?.data;
    if (data is Map && data['error'] is Map) {
      final message = (data['error'] as Map)['message'];
      if (message != null) return message.toString();
    }
    if (e.type == DioExceptionType.connectionError ||
        e.type == DioExceptionType.connectionTimeout) {
      return 'Cannot reach your school just now. Try again in a moment.';
    }
    return 'That did not work. Please try again.';
  }
}
