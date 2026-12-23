import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_theme.dart';
import '../../core/widgets/async_view.dart';
import 'my_work_controller.dart';

/// A teacher's own attendance and leave.
class MyWorkView extends GetView<MyWorkController> {
  const MyWorkView({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('My attendance'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Attendance'),
              Tab(text: 'Leave'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            Obx(
              () => AsyncView(
                isLoading: controller.isLoading.value,
                error: controller.error.value,
                isEmpty: false,
                onRetry: controller.load,
                builder: (_) => _AttendanceTab(controller: controller),
              ),
            ),
            Obx(
              () => AsyncView(
                isLoading: controller.isLoading.value,
                error: controller.error.value,
                isEmpty: controller.balances.isEmpty,
                emptyTitle: 'No leave set up yet',
                emptyMessage:
                    'Your school has not set up staff leave. Ask the office.',
                onRetry: controller.load,
                builder: (_) => _LeaveTab(controller: controller),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

const _padding = EdgeInsets.fromLTRB(16, 16, 16, 32);

class _Panel extends StatelessWidget {
  const _Panel({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: colors.outlineVariant),
      ),
      child: child,
    );
  }
}

String _clock(DateTime? time) =>
    time == null ? '–' : DateFormat('h:mm a').format(time);

Color _toneOf(String status) => switch (status) {
  'PRESENT' || 'APPROVED' => AppTheme.leaf,
  'ABSENT' || 'REJECTED' => AppTheme.coral,
  'HALF_DAY' || 'MISSING_CHECK_OUT' || 'PENDING' => AppTheme.apricot,
  'ON_LEAVE' => AppTheme.sky,
  _ => Colors.grey,
};

/// A coloured dot and the word beside it: never the colour alone.
class _Status extends StatelessWidget {
  const _Status({required this.status, required this.label});

  final String status;
  final String label;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Container(
        width: 10,
        height: 10,
        decoration: BoxDecoration(
          color: _toneOf(status),
          shape: BoxShape.circle,
        ),
      ),
      const SizedBox(width: 7),
      Flexible(
        child: Text(label, style: Theme.of(context).textTheme.titleSmall),
      ),
    ],
  );
}

/* -------------------------------------------------------------------------- */
/* Attendance                                                                 */
/* -------------------------------------------------------------------------- */

class _AttendanceTab extends StatelessWidget {
  const _AttendanceTab({required this.controller});

  final MyWorkController controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return ListView(
      padding: _padding,
      children: [
        _TodayPanel(controller: controller),
        const SizedBox(height: 8),
        Obx(
          () => Row(
            children: [
              IconButton(
                onPressed: () => controller.moveMonth(-1),
                icon: const Icon(Icons.chevron_left_rounded),
                tooltip: 'Month before',
              ),
              Expanded(
                child: Text(
                  DateFormat('MMMM yyyy').format(controller.month.value),
                  textAlign: TextAlign.center,
                  style: theme.textTheme.titleMedium,
                ),
              ),
              IconButton(
                onPressed: controller.isThisMonth
                    ? null
                    : () => controller.moveMonth(1),
                icon: const Icon(Icons.chevron_right_rounded),
                tooltip: 'Month after',
              ),
            ],
          ),
        ),
        Obx(() {
          final totals = controller.totals;
          if (totals.isEmpty) return const SizedBox.shrink();
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(
              '${totals['present']} present, ${totals['absent']} absent, '
              '${totals['leave']} on leave, ${totals['late']} late',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium,
            ),
          );
        }),
        Obx(() {
          if (controller.days.isEmpty) {
            return Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                'Nothing recorded this month.',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium,
              ),
            );
          }
          return Column(
            children: [
              for (final day in controller.days)
                _DayRow(day: day, controller: controller),
            ],
          );
        }),
      ],
    );
  }
}

class _TodayPanel extends StatelessWidget {
  const _TodayPanel({required this.controller});

  final MyWorkController controller;

  Future<void> _press(BuildContext context) async {
    // Said before the phone's own question, which cannot say why.
    if (!await controller.phone.hasPermission()) {
      if (!context.mounted) return;
      final agreed = await showDialog<bool>(
        context: context,
        builder: (_) => const _LocationNotice(),
      );
      if (agreed != true) return;
    }
    await controller.check();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return _Panel(
      child: Obx(() {
        if (!controller.ready.value) {
          return Text(
            'Your school has not set up staff attendance yet. Ask the office '
            'to add its location.',
            style: theme.textTheme.bodyMedium,
          );
        }
        final day = controller.day.value;
        final outcome = controller.outcome.value;
        final checking = controller.isChecking.value;
        final leaving = controller.next.value == 'OUT';

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('TODAY', style: theme.textTheme.labelSmall),
            const SizedBox(height: 8),
            if (day != null && day.label.isNotEmpty)
              _Status(status: day.status, label: day.label),
            if (day?.firstIn != null) ...[
              const SizedBox(height: 6),
              Text(
                'In ${_clock(day!.firstIn)}   Out ${_clock(day.lastOut)}',
                style: theme.textTheme.bodyMedium,
              ),
            ],
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: checking ? null : () => _press(context),
              icon: checking
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Icon(
                      leaving
                          ? Icons.logout_rounded
                          : Icons.location_on_rounded,
                    ),
              label: Text(
                checking
                    ? 'Finding your phone…'
                    : leaving
                    ? 'Check out'
                    : 'Check in',
              ),
            ),
            if (outcome != null) ...[
              const SizedBox(height: 12),
              Semantics(
                liveRegion: true,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      outcome.ok
                          ? Icons.check_circle_rounded
                          : Icons.error_outline_rounded,
                      size: 20,
                      color: outcome.ok ? AppTheme.leaf : AppTheme.coral,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        outcome.text,
                        style: theme.textTheme.bodyMedium,
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 10),
            Text(
              'Your location is read only when you press this button.',
              style: theme.textTheme.bodySmall,
            ),
          ],
        );
      }),
    );
  }
}

/// What the school records and who sees it, in plain words, before anything
/// is asked for.
class _LocationNotice extends StatelessWidget {
  const _LocationNotice();

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Your location, and why'),
    content: const SingleChildScrollView(
      child: Text(
        'Poetree Kids collects your location when you press Check in or Check '
        'out, to confirm that you are at school.\n\n'
        'It is read once for each press. The app never follows you, and reads '
        'nothing while it is closed.\n\n'
        'Your school keeps the time, the place and the distance from school, '
        'including tries that were turned away. The school admin, and staff '
        'they allow, can see your attendance and how far away a refused try '
        'was.\n\n'
        'You can say no. Ask the office to mark your attendance instead.',
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.of(context).pop(false),
        child: const Text('Not now'),
      ),
      TextButton(
        onPressed: () => Navigator.of(context).pop(true),
        child: const Text('Continue'),
      ),
    ],
  );
}

class _DayRow extends StatelessWidget {
  const _DayRow({required this.day, required this.controller});

  final WorkDay day;
  final MyWorkController controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final asked = controller.correctionFor(day.date);
    final extras = [
      if (day.firstIn != null)
        'In ${_clock(day.firstIn)}, out ${_clock(day.lastOut)}',
      if (day.late) 'Late',
      if (day.leftEarly) 'Left early',
      if (day.halfDayLeave) 'Half on leave',
      if (day.officeNote != null) 'Marked by the office: ${day.officeNote}',
      if (asked?.status == 'PENDING') 'Correction waiting for an answer',
      if (asked?.status == 'REJECTED')
        'Correction refused: ${asked?.decisionNote ?? ''}',
    ];

    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: asked?.status == 'PENDING'
          ? null
          : () => showModalBottomSheet<void>(
              context: context,
              isScrollControlled: true,
              showDragHandle: true,
              builder: (_) =>
                  _CorrectionSheet(day: day, controller: controller),
            ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 68,
              child: Text(
                DateFormat('EEE d').format(day.date),
                style: theme.textTheme.titleSmall,
              ),
            ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _Status(status: day.status, label: day.label),
                  for (final extra in extras)
                    Padding(
                      padding: const EdgeInsets.only(top: 3),
                      child: Text(extra, style: theme.textTheme.bodySmall),
                    ),
                ],
              ),
            ),
            Icon(
              Icons.edit_calendar_rounded,
              size: 18,
              color: theme.colorScheme.outline,
              semanticLabel: 'Ask for a correction',
            ),
          ],
        ),
      ),
    );
  }
}

class _CorrectionSheet extends StatefulWidget {
  const _CorrectionSheet({required this.day, required this.controller});

  final WorkDay day;
  final MyWorkController controller;

  @override
  State<_CorrectionSheet> createState() => _CorrectionSheetState();
}

class _CorrectionSheetState extends State<_CorrectionSheet> {
  final _reason = TextEditingController();
  String _mark = 'PRESENT';
  String? _error;
  bool _sending = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final reason = _reason.text.trim();
    if (reason.length < 5) {
      setState(() => _error = 'Say what happened, in a few words.');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final problem = await widget.controller.askCorrection(
      widget.day.date,
      _mark,
      reason,
    );
    if (!mounted) return;
    if (problem == null) {
      Navigator.of(context).pop();
      return;
    }
    setState(() {
      _sending = false;
      _error = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(
        20,
        0,
        20,
        24 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Correct ${DateFormat('EEEE d MMMM').format(widget.day.date)}',
            style: theme.textTheme.titleLarge,
          ),
          const SizedBox(height: 6),
          Text(
            'Your school decides, and the answer appears here.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 16),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'PRESENT', label: Text('I was present')),
              ButtonSegment(value: 'HALF_DAY', label: Text('Half the day')),
            ],
            selected: {_mark},
            onSelectionChanged: (choice) =>
                setState(() => _mark = choice.first),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _reason,
            maxLength: 300,
            maxLines: 3,
            minLines: 2,
            decoration: InputDecoration(
              labelText: 'What happened',
              hintText: 'Such as: my phone was flat',
              errorText: _error,
              errorMaxLines: 3,
            ),
          ),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: _sending ? null : _send,
            child: Text(_sending ? 'Sending…' : 'Send'),
          ),
        ],
      ),
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Leave                                                                      */
/* -------------------------------------------------------------------------- */

class _LeaveTab extends StatelessWidget {
  const _LeaveTab({required this.controller});

  final MyWorkController controller;

  static const _labels = {
    'PENDING': 'Waiting',
    'APPROVED': 'Approved',
    'REJECTED': 'Refused',
    'CANCELLED': 'Cancelled',
  };

  Future<void> _cancel(BuildContext context, LeaveRequest request) async {
    final messenger = ScaffoldMessenger.of(context);
    final sure = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: const Text('Cancel this leave?'),
        content: Text('${request.type}, ${request.when}'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialog).pop(false),
            child: const Text('Keep it'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialog).pop(true),
            child: const Text('Yes, cancel it'),
          ),
        ],
      ),
    );
    if (sure != true) return;
    final problem = await controller.cancelLeave(request.id);
    messenger.showSnackBar(
      SnackBar(content: Text(problem ?? 'Leave cancelled.')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Obx(
      () => ListView(
        padding: _padding,
        children: [
          FilledButton.icon(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => _AskLeaveView(controller: controller),
              ),
            ),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Ask for leave'),
          ),
          const SizedBox(height: 16),
          _Panel(
            child: Column(
              children: [
                for (final balance in controller.balances)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            balance.name,
                            style: theme.textTheme.titleSmall,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            balance.label,
                            textAlign: TextAlign.end,
                            style: theme.textTheme.bodyMedium,
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Text('YOUR REQUESTS', style: theme.textTheme.labelSmall),
          const SizedBox(height: 10),
          if (controller.requests.isEmpty)
            Text('Nothing asked for yet.', style: theme.textTheme.bodyMedium),
          for (final request in controller.requests)
            _Panel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _Status(
                    status: request.status,
                    label: _labels[request.status] ?? request.status,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${request.type}, ${request.when}',
                    style: theme.textTheme.bodyMedium,
                  ),
                  Text(request.reason, style: theme.textTheme.bodySmall),
                  if (request.decisionNote != null)
                    Text(
                      '${request.decidedBy ?? 'The office'}: '
                      '${request.decisionNote}',
                      style: theme.textTheme.bodySmall,
                    ),
                  if (request.canCancel(controller.today()))
                    TextButton(
                      onPressed: () => _cancel(context, request),
                      child: const Text('Cancel this leave'),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _AskLeaveView extends StatefulWidget {
  const _AskLeaveView({required this.controller});

  final MyWorkController controller;

  @override
  State<_AskLeaveView> createState() => _AskLeaveViewState();
}

class _AskLeaveViewState extends State<_AskLeaveView> {
  final _reason = TextEditingController();
  late String _typeId = widget.controller.balances.first.typeId;
  late DateTime _start = DateUtils.dateOnly(widget.controller.today());
  late DateTime _end = _start;
  bool _halfDay = false;
  String? _error;
  bool _sending = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pick({required bool first}) async {
    final today = widget.controller.today();
    final chosen = await showDatePicker(
      context: context,
      initialDate: first ? _start : _end,
      // Sick leave is often asked for afterwards.
      firstDate: first ? DateTime(today.year, today.month - 2) : _start,
      lastDate: DateTime(today.year + 1, today.month, today.day),
    );
    if (chosen == null) return;
    setState(() {
      if (first) {
        _start = chosen;
        if (_halfDay || _end.isBefore(chosen)) _end = chosen;
      } else {
        _end = chosen;
      }
    });
  }

  Future<void> _send() async {
    final reason = _reason.text.trim();
    if (reason.length < 3) {
      setState(() => _error = 'Give a reason.');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final problem = await widget.controller.askLeave(
      typeId: _typeId,
      start: _start,
      end: _halfDay ? _start : _end,
      halfDay: _halfDay,
      reason: reason,
    );
    if (!mounted) return;
    if (problem == null) {
      Navigator.of(context).pop();
      return;
    }
    setState(() {
      _sending = false;
      _error = problem;
    });
  }

  Widget _date(String label, DateTime value, {required bool first}) => ListTile(
    contentPadding: EdgeInsets.zero,
    title: Text(label),
    subtitle: Text(DateFormat('EEEE d MMMM yyyy').format(value)),
    trailing: const Icon(Icons.calendar_today_rounded),
    onTap: () => _pick(first: first),
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Ask for leave')),
      body: ListView(
        padding: _padding,
        children: [
          DropdownButtonFormField<String>(
            initialValue: _typeId,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Kind of leave'),
            items: [
              for (final balance in widget.controller.balances)
                DropdownMenuItem(
                  value: balance.typeId,
                  child: Text(
                    '${balance.name} (${balance.label.toLowerCase()})',
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
            ],
            onChanged: (value) => setState(() => _typeId = value ?? _typeId),
          ),
          const SizedBox(height: 8),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Only half a day'),
            value: _halfDay,
            onChanged: (value) => setState(() => _halfDay = value),
          ),
          _date(_halfDay ? 'Day' : 'First day', _start, first: true),
          if (!_halfDay) _date('Last day', _end, first: false),
          const SizedBox(height: 8),
          TextField(
            controller: _reason,
            maxLength: 500,
            maxLines: 4,
            minLines: 2,
            decoration: const InputDecoration(labelText: 'Reason'),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  _error!,
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              ),
            ),
          FilledButton(
            onPressed: _sending ? null : _send,
            child: Text(_sending ? 'Sending…' : 'Send'),
          ),
          const SizedBox(height: 8),
          Text(
            'Weekly days off and holidays are not counted.',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}
