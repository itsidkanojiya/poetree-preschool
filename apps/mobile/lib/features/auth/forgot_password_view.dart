import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../core/widgets/password_field.dart';
import 'forgot_password_controller.dart';

/// Setting a new password without ringing the school.
///
/// Two steps on one screen: who you are, then the code with a new password.
/// The code goes to the address already on the account, so nothing here asks
/// where to send it — and the reply only ever shows enough of that address to
/// recognise.
class ForgotPasswordView extends StatefulWidget {
  const ForgotPasswordView({super.key});

  @override
  State<ForgotPasswordView> createState() => _ForgotPasswordViewState();
}

class _ForgotPasswordViewState extends State<ForgotPasswordView> {
  final _controller = Get.put(ForgotPasswordController());

  final _identifier = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  final _again = TextEditingController();

  @override
  void dispose() {
    for (final c in [_identifier, _code, _password, _again]) {
      c.dispose();
    }
    Get.delete<ForgotPasswordController>();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Forgotten your password')),
      body: Obx(() {
        if (_controller.isDone.value) {
          return ListView(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 32),
            children: [
              Icon(
                Icons.check_circle_rounded,
                size: 56,
                color: theme.colorScheme.primary,
              ),
              const SizedBox(height: 16),
              Text(
                'Your password has been changed',
                style: theme.textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              Text(
                'Sign in with the new one. Any other device that was signed '
                'in has been signed out.',
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: 24),
              FilledButton(
                onPressed: () => Get.back<void>(),
                child: const Text('Back to sign in'),
              ),
            ],
          );
        }

        final waitingForCode = _controller.challengeId.value != null;
        final busy = _controller.isBusy.value;

        return ListView(
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 32),
          children: [
            if (!waitingForCode) ...[
              Text(
                'We will send a code to the email address on your account. If '
                'there is none, the school office can set a new password for '
                'you.',
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _identifier,
                autocorrect: false,
                decoration: const InputDecoration(
                  labelText: 'Your mobile number or email',
                ),
              ),
            ] else ...[
              Text(
                _controller.delivered.value
                    ? 'A code has gone to ${_controller.sentTo.value}. '
                          'Check the spam folder if it is not there.'
                    : 'No message is really sent from this school yet — the '
                          'code is the fixed one.',
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: 20),
              TextField(
                controller: _code,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'The code'),
              ),
              const SizedBox(height: 14),
              PasswordField(
                controller: _password,
                label: 'Your new password',
                helperText: 'At least 8 characters, with a letter and a number',
                autofillHints: const [AutofillHints.newPassword],
              ),
              const SizedBox(height: 14),
              PasswordField(controller: _again, label: 'Type it once more'),
            ],

            if (_controller.errorMessage.value != null) ...[
              const SizedBox(height: 16),
              Text(
                _controller.errorMessage.value!,
                style: TextStyle(color: theme.colorScheme.error, fontSize: 13),
              ),
            ],

            const SizedBox(height: 24),
            FilledButton(
              onPressed: busy
                  ? null
                  : () => waitingForCode
                        ? _controller.setNewPassword(
                            identifier: _identifier.text,
                            code: _code.text,
                            password: _password.text,
                            confirmPassword: _again.text,
                          )
                        : _controller.sendCode(_identifier.text),
              child: Text(
                busy
                    ? 'Working…'
                    : waitingForCode
                    ? 'Change my password'
                    : 'Send me a code',
              ),
            ),
          ],
        );
      }),
    );
  }
}
