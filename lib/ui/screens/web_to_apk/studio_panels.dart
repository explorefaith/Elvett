import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../data/models/studio_models.dart';
import '../../../data/web_to_apk/image_prep.dart';
import '../../components/glass_button.dart';
import '../../components/glass_panel.dart';
import '../../components/glass_progress.dart';

const TextStyle _monoStyle = TextStyle(
  fontFamily: 'monospace',
  fontSize: 11.5,
  height: 1.45,
  color: AppColors.textSecondary,
);

class StudioPill extends StatelessWidget {
  const StudioPill({super.key, required this.text, this.tone = 'neutral', this.mono = false});
  final String text;
  final String tone;
  final bool mono;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, border) = switch (tone) {
      'good' => (AppColors.successSurface, AppColors.success, const Color(0xFFB8CFBD)),
      'warn' => (AppColors.warningSurface, AppColors.warning, const Color(0xFFDCC59E)),
      'bad' => (AppColors.errorSurface, AppColors.danger, const Color(0xFFD8B3A7)),
      'info' => (AppColors.infoSurface, AppColors.info, const Color(0xFFB9D4F5)),
      _ => (AppColors.neutralSurface, AppColors.textSecondary, AppColors.border),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: border),
      ),
      child: Text(
        text,
        style: mono
            ? _monoStyle.copyWith(fontSize: 10.5, color: fg, height: 1.1)
            : AppText.caption(10.5, color: fg).copyWith(fontWeight: FontWeight.w700, height: 1.1),
      ),
    );
  }
}

class StudioStatusPill extends StatelessWidget {
  const StudioStatusPill({super.key, required this.status});
  final String status;

  @override
  Widget build(BuildContext context) {
    final (label, tone) = switch (status) {
      'uploading' => ('Uploading', 'warn'),
      'queued' => ('Queued', 'warn'),
      'running' => ('Building', 'warn'),
      'succeeded' => ('Built', 'good'),
      'failed' => ('Failed', 'bad'),
      'cancelled' => ('Cancelled', 'neutral'),
      _ => (status.replaceAll('_', ' '), 'neutral'),
    };
    return StudioPill(text: label, tone: tone);
  }
}

class StudioToggleRow extends StatelessWidget {
  const StudioToggleRow({
    super.key,
    required this.title,
    required this.subtitle,
    required this.value,
    required this.onChanged,
  });

  final String title;
  final String subtitle;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppText.sans(13.5, weight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text(subtitle, style: AppText.caption(11.5, color: AppColors.textMuted)),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Switch(value: value, onChanged: onChanged),
        ],
      ),
    );
  }
}

class StudioColorField extends StatelessWidget {
  const StudioColorField({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
    required this.controller,
  });

  final String label;
  final String value;
  final ValueChanged<String> onChanged;
  final TextEditingController controller;

  static const _swatches = [
    '#141414',
    '#9A6B43',
    '#C08A60',
    '#1560C9',
    '#5D3BD8',
    '#3F6F52',
    '#B3261E',
    '#FFFFFF',
    '#F6EFE8',
    '#0E1220',
  ];

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: AppText.caption(11, color: AppColors.textSecondary)),
        const SizedBox(height: 8),
        Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: _parseHex(value) ?? AppColors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: SizedBox(
                height: 44,
                child: TextField(
                  controller: controller,
                  onChanged: (next) => onChanged(next.toUpperCase()),
                  maxLength: 7,
                  style: AppText.sans(13, weight: FontWeight.w600),
                  decoration: InputDecoration(
                    counterText: '',
                    isDense: true,
                    hintText: '#RRGGBB',
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: _swatches.map((color) {
            final selected = color == value.toUpperCase();
            final fill = _parseHex(color) ?? AppColors.white;
            return GestureDetector(
              onTap: () {
                controller.text = color;
                onChanged(color);
              },
              child: Container(
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  color: fill,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: selected ? AppColors.ink : AppColors.border,
                    width: selected ? 2.5 : 1,
                  ),
                ),
              ),
            );
          }).toList(),
        ),
      ],
    );
  }
}

Color? _parseHex(String value) {
  final clean = value.replaceFirst('#', '');
  if (clean.length != 6) return null;
  final parsed = int.tryParse(clean, radix: 16);
  if (parsed == null) return null;
  return Color(0xFF000000 | parsed);
}

class StudioImageField extends StatelessWidget {
  const StudioImageField({
    super.key,
    required this.title,
    required this.subtitle,
    required this.image,
    required this.onPick,
    required this.onRemove,
    required this.busy,
    this.square = true,
  });

  final String title;
  final String subtitle;
  final PreparedStudioImage? image;
  final VoidCallback onPick;
  final VoidCallback? onRemove;
  final bool busy;
  final bool square;

  @override
  Widget build(BuildContext context) {
    final width = square ? 76.0 : 84.0;
    final height = square ? 76.0 : 104.0;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.textPrimary.withValues(alpha: 0.035),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(square ? 18 : 12),
            child: Container(
              width: width,
              height: height,
              color: AppColors.white,
              alignment: Alignment.center,
              child: image == null
                  ? const Icon(AppIcons.brokenImage, color: AppColors.textMuted, size: 24)
                  : Image.memory(image!.bytes, fit: square ? BoxFit.cover : BoxFit.contain, width: width, height: height),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppText.sans(13.5, weight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text(
                  image == null ? subtitle : '${image!.width}×${image!.height} PNG · ${formatSize(image!.bytes.length)}',
                  style: AppText.caption(11.5, color: AppColors.textMuted),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    GlassButton(
                      text: busy ? 'Processing…' : image == null ? 'Choose image' : 'Replace',
                      icon: const Icon(AppIcons.upload),
                      style: GlassButtonStyle.secondary,
                      width: 150,
                      height: 38,
                      onPressed: busy ? null : onPick,
                    ),
                    if (image != null && onRemove != null)
                      GlassButton(
                        text: 'Remove',
                        style: GlassButtonStyle.secondary,
                        width: 92,
                        height: 38,
                        onPressed: busy ? null : onRemove,
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class StudioAnalysisPanel extends StatelessWidget {
  const StudioAnalysisPanel({
    super.key,
    required this.analysis,
    required this.zipName,
    required this.zipSize,
    required this.analyzing,
    required this.onEntryChanged,
    required this.onChooseAnother,
  });

  final StudioAnalysis analysis;
  final String zipName;
  final int zipSize;
  final bool analyzing;
  final ValueChanged<String> onEntryChanged;
  final VoidCallback onChooseAnother;

  @override
  Widget build(BuildContext context) {
    final categories = analysis.counts.byCategory.entries.where((entry) => entry.value > 0).toList();
    return GlassPanel(
      padding: const EdgeInsets.all(AppSpacing.md),
      radius: 24,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('PROJECT ANALYSIS', style: AppText.label(10.5, color: AppColors.brand)),
                    const SizedBox(height: 4),
                    Text(zipName, maxLines: 2, overflow: TextOverflow.ellipsis, style: AppText.serif(19, weight: FontWeight.w600)),
                    const SizedBox(height: 3),
                    Text(
                      '${formatSize(zipSize)} archive · ${analysis.totalFiles} files extracted · '
                      '${analysis.offlineReady ? 'runs fully offline' : '${analysis.externalDomains.length} external domain(s)'}',
                      style: AppText.caption(11.5, color: AppColors.textMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              if (analyzing)
                const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
              else
                GlassButton(
                  text: 'Change ZIP',
                  style: GlassButtonStyle.secondary,
                  width: 112,
                  height: 38,
                  onPressed: onChooseAnother,
                ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _StatTile(
                  label: analysis.ok ? 'Ready' : 'Blocked',
                  value: analysis.ok ? 'Valid' : '${analysis.errorCount} error(s)',
                  icon: analysis.ok ? AppIcons.done : AppIcons.error,
                  tone: analysis.ok ? 'good' : 'bad',
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _StatTile(
                  label: 'Warnings',
                  value: '${analysis.warningCount}',
                  icon: AppIcons.error,
                  tone: analysis.warningCount > 0 ? 'warn' : 'good',
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _StatTile(
                  label: 'Errors',
                  value: '${analysis.errorCount}',
                  icon: AppIcons.done,
                  tone: analysis.errorCount > 0 ? 'bad' : 'good',
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Text('Main HTML entry point', style: AppText.sans(13, weight: FontWeight.w700)),
          const SizedBox(height: 8),
          if (analysis.entryPoints.length > 1)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(
                color: AppColors.white,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppColors.border),
              ),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: analysis.selectedEntry,
                  isExpanded: true,
                  borderRadius: BorderRadius.circular(14),
                  items: analysis.entryPoints
                      .map((entry) => DropdownMenuItem(value: entry, child: Text(entry, style: _monoStyle)))
                      .toList(),
                  onChanged: analyzing ? null : (value) {
                    if (value != null) onEntryChanged(value);
                  },
                ),
              ),
            )
          else
            Container(
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: AppColors.white,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppColors.border),
              ),
              child: Row(
                children: [
                  const Icon(AppIcons.source, size: 18, color: AppColors.brand),
                  const SizedBox(width: 8),
                  Expanded(child: Text(analysis.selectedEntry, style: _monoStyle)),
                  const StudioPill(text: 'Auto-detected', tone: 'good'),
                ],
              ),
            ),
          if (analysis.entryPoints.length > 1) ...[
            const SizedBox(height: 6),
            Text(
              'Recommended: ${analysis.recommendedEntry}. Switching re-checks local resources.',
              style: AppText.caption(11, color: AppColors.textMuted),
            ),
          ],
          const SizedBox(height: 14),
          Text('Assets detected', style: AppText.sans(13, weight: FontWeight.w700)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              for (final entry in categories) StudioPill(text: '${entry.key} ${entry.value}', mono: true),
              StudioPill(text: 'Total ${analysis.totalFiles}', mono: true),
            ],
          ),
          if (analysis.missingResources.isNotEmpty) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(child: Text('Missing local resources', style: AppText.sans(13, weight: FontWeight.w700))),
                StudioPill(text: '${analysis.missingResources.length}', tone: 'warn'),
              ],
            ),
            const SizedBox(height: 8),
            Container(
              constraints: const BoxConstraints(maxHeight: 150),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.warningSurface.withValues(alpha: 0.55),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFFE2CFA8)),
              ),
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final item in analysis.missingResources.take(12))
                      Padding(
                        padding: const EdgeInsets.only(bottom: 5),
                        child: Text('${item.reference}  ·  in ${item.file}', style: _monoStyle.copyWith(color: AppColors.warning)),
                      ),
                    if (analysis.missingResources.length > 12)
                      Text('+${analysis.missingResources.length - 12} more', style: AppText.caption(11, color: AppColors.textMuted)),
                  ],
                ),
              ),
            ),
          ],
          if (analysis.externalDomains.isNotEmpty) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(child: Text('External dependencies', style: AppText.sans(13, weight: FontWeight.w700))),
                StudioPill(text: '${analysis.externalDomains.length} domain(s)', tone: 'warn'),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 7,
              runSpacing: 7,
              children: [
                for (final domain in analysis.externalDomains.take(14)) StudioPill(text: domain, tone: 'warn', mono: true),
                if (analysis.externalDomains.length > 14) StudioPill(text: '+${analysis.externalDomains.length - 14} more'),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              'External resources are requested at runtime. Turn on Internet permission below if this project needs them.',
              style: AppText.caption(11, color: AppColors.textMuted),
            ),
          ],
          const SizedBox(height: 12),
          Theme(
            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: const EdgeInsets.only(bottom: 6),
              title: Text('Project structure (${analysis.totalFiles} files)', style: AppText.sans(13, weight: FontWeight.w700)),
              children: [
                Container(
                  constraints: const BoxConstraints(maxHeight: 220),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppColors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: SingleChildScrollView(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        for (final file in analysis.files.take(120))
                          Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(
                              children: [
                                const Icon(AppIcons.source, size: 12, color: AppColors.brand),
                                const SizedBox(width: 6),
                                Expanded(child: Text(file.path, style: _monoStyle)),
                                if (file.size > 0) Text(formatSize(file.size), style: AppText.caption(10, color: AppColors.textFaint)),
                              ],
                            ),
                          ),
                        if (analysis.filesTruncated || analysis.files.length > 120)
                          Text('Showing a compact preview of the archive.', style: AppText.caption(11, color: AppColors.textMuted)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Text('Compatibility report', style: AppText.sans(13, weight: FontWeight.w700)),
          const SizedBox(height: 8),
          if (analysis.issues.isEmpty)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.successSurface.withValues(alpha: 0.7),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFFB8CFBD)),
              ),
              child: Row(
                children: [
                  const Icon(AppIcons.done, color: AppColors.success, size: 20),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Text(
                      'No compatibility issues detected. Local links resolved and the project can run offline.',
                      style: AppText.sans(12, color: AppColors.success, weight: FontWeight.w600),
                    ),
                  ),
                ],
              ),
            )
          else
            Column(
              children: [
                for (final issue in analysis.issues)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _IssueTile(issue: issue),
                  ),
              ],
            ),
          const SizedBox(height: 6),
          Text(
            'Your files are never executed on this device or the website. Analysis runs locally and again inside the isolated build worker.',
            style: AppText.caption(11, color: AppColors.textMuted),
          ),
        ],
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({required this.label, required this.value, required this.icon, required this.tone});
  final String label;
  final String value;
  final IconData icon;
  final String tone;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, border) = switch (tone) {
      'good' => (AppColors.successSurface, AppColors.success, const Color(0xFFC6D9CB)),
      'warn' => (AppColors.warningSurface, AppColors.warning, const Color(0xFFE2CFA8)),
      'bad' => (AppColors.errorSurface, AppColors.danger, const Color(0xFFDFBCB1)),
      _ => (AppColors.neutralSurface, AppColors.textSecondary, AppColors.border),
    };
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: bg.withValues(alpha: 0.75), borderRadius: BorderRadius.circular(14), border: Border.all(color: border)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 17, color: fg),
          const SizedBox(height: 6),
          FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(value, style: AppText.sans(15, weight: FontWeight.w800, color: fg))),
          const SizedBox(height: 1),
          Text(label, style: AppText.caption(10.5, color: AppColors.textMuted)),
        ],
      ),
    );
  }
}

class _IssueTile extends StatelessWidget {
  const _IssueTile({required this.issue});
  final StudioIssue issue;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, icon) = switch (issue.severity) {
      'error' => (AppColors.errorSurface, AppColors.danger, AppIcons.close),
      'warning' => (AppColors.warningSurface, AppColors.warning, AppIcons.error),
      _ => (AppColors.infoSurface, AppColors.info, AppIcons.feature),
    };
    return Container(
      padding: const EdgeInsets.all(11),
      decoration: BoxDecoration(
        color: bg.withValues(alpha: 0.55),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: fg.withValues(alpha: 0.22)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 26,
            height: 26,
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
            child: Icon(icon, size: 15, color: fg),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(issue.title, style: AppText.sans(12.5, weight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text(issue.detail, style: AppText.caption(11.5, color: AppColors.textSecondary)),
                if (issue.file != null && issue.file!.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(issue.file!, style: _monoStyle.copyWith(fontSize: 10)),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class StudioLogsPanel extends StatefulWidget {
  const StudioLogsPanel({super.key, required this.logs, this.maxHeight = 260, this.title = 'Build logs'});
  final List<StudioLogEntry> logs;
  final double maxHeight;
  final String title;

  @override
  State<StudioLogsPanel> createState() => _StudioLogsPanelState();
}

class _StudioLogsPanelState extends State<StudioLogsPanel> {
  final ScrollController _controller = ScrollController();

  @override
  void didUpdateWidget(covariant StudioLogsPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.logs.length != oldWidget.logs.length) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_controller.hasClients) {
          _controller.jumpTo(_controller.position.maxScrollExtent);
        }
      });
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: Text(widget.title, style: AppText.sans(13, weight: FontWeight.w700))),
            StudioPill(text: '${widget.logs.length} entries'),
          ],
        ),
        const SizedBox(height: 8),
        Container(
          height: widget.maxHeight,
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: AppColors.ink, borderRadius: BorderRadius.circular(16)),
          child: widget.logs.isEmpty
              ? Center(child: Text('Waiting for the build worker…', style: _monoStyle.copyWith(color: AppColors.white.withValues(alpha: 0.55))))
              : SingleChildScrollView(
                  controller: _controller,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      for (final entry in widget.logs)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 3),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${entry.at.toLocal().hour.toString().padLeft(2, '0')}:${entry.at.toLocal().minute.toString().padLeft(2, '0')}:${entry.at.toLocal().second.toString().padLeft(2, '0')} ',
                                style: _monoStyle.copyWith(color: AppColors.white.withValues(alpha: 0.4), fontSize: 10.5),
                              ),
                              Expanded(
                                child: Text(
                                  entry.message,
                                  style: _monoStyle.copyWith(
                                    color: entry.level == 'error'
                                        ? const Color(0xFFF5C2B8)
                                        : entry.level == 'warning'
                                            ? const Color(0xFFF2D09B)
                                            : entry.level == 'success'
                                                ? const Color(0xFFB9E2C7)
                                                : AppColors.white.withValues(alpha: 0.88),
                                    fontSize: 10.5,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
        ),
      ],
    );
  }
}

class StudioBuildProgressPanel extends StatelessWidget {
  const StudioBuildProgressPanel({
    super.key,
    required this.job,
    required this.onRetry,
    required this.onNewBuild,
    required this.retrying,
  });

  final StudioBuildJob job;
  final VoidCallback onRetry;
  final VoidCallback onNewBuild;
  final bool retrying;

  String _stageState(int index) {
    if (job.isSucceeded) return 'done';
    var current = job.stage == 'queued' || job.stage == 'uploading' ? 1 : studioStageIndex(job.stage);
    if (job.isFailed && index == current) return 'failed';
    if (index < current) return 'done';
    if (index == current) return 'active';
    return 'pending';
  }

  @override
  Widget build(BuildContext context) {
    final current = job.stage == 'queued' || job.stage == 'uploading' ? 1 : studioStageIndex(job.stage);
    final currentLabel = studioStages[current.clamp(0, studioStages.length - 1)].label;
    final start = job.startedAt ?? job.createdAt ?? DateTime.now();
    final end = job.completedAt ?? DateTime.now();
    final elapsed = end.difference(start).inMilliseconds;
    return Column(
      children: [
        GlassPanel(
          padding: const EdgeInsets.all(AppSpacing.md),
          radius: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(job.isFailed ? 'BUILD STOPPED' : 'BUILDING ON THE WORKER', style: AppText.label(10.5, color: AppColors.brand)),
                        const SizedBox(height: 4),
                        Text(
                          job.isFailed ? '${job.displayName} could not be built.' : 'Building ${job.displayName}…',
                          style: AppText.serif(20, weight: FontWeight.w600),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '${job.displayPackage}${job.config?.versionName != null ? ' · v${job.config!.versionName}' : ''} · ${formatSize(job.uploadSize)} project',
                          style: AppText.caption(11.5, color: AppColors.textMuted),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text('${job.progress}%', style: AppText.serif(28, weight: FontWeight.w600)),
                      Text(job.isFailed ? 'stopped' : job.isActive ? 'in progress' : 'done', style: AppText.caption(10.5, color: AppColors.textMuted)),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 12),
              GlassProgressBar(value: job.progress / 100, height: 8),
              const SizedBox(height: 10),
              Wrap(
                spacing: 12,
                runSpacing: 4,
                children: [
                  Text(currentLabel, style: AppText.caption(11.5, color: AppColors.textSecondary)),
                  Text('Elapsed ${formatStudioDuration(elapsed)}', style: AppText.caption(11.5, color: AppColors.textMuted)),
                  if (job.attempts > 1) Text('Attempt ${job.attempts}', style: AppText.caption(11.5, color: AppColors.textMuted)),
                ],
              ),
              const SizedBox(height: 14),
              for (var i = 0; i < studioStages.length; i++) _stageRow(i),
            ],
          ),
        ),
        if (job.isFailed) ...[
          const SizedBox(height: 12),
          GlassPanel(
            padding: const EdgeInsets.all(AppSpacing.md),
            radius: 22,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(AppIcons.error, color: AppColors.danger, size: 22),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(job.status == 'cancelled' ? 'Build cancelled' : 'The build failed', style: AppText.serif(18, weight: FontWeight.w600)),
                          const SizedBox(height: 4),
                          Text(
                            job.errorMessage ?? 'The build worker stopped before finishing. Check the build logs and try again.',
                            style: AppText.caption(12, color: AppColors.textSecondary),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    if (job.status != 'cancelled')
                      GlassButton(
                        text: retrying ? 'Retrying…' : 'Retry build',
                        icon: const Icon(AppIcons.retry),
                        width: 170,
                        height: 44,
                        onPressed: retrying ? null : onRetry,
                      ),
                    GlassButton(
                      text: 'Start a new build',
                      style: GlassButtonStyle.secondary,
                      width: 180,
                      height: 44,
                      onPressed: onNewBuild,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 12),
        GlassPanel(
          padding: const EdgeInsets.all(AppSpacing.md),
          radius: 22,
          child: StudioLogsPanel(logs: job.logs),
        ),
      ],
    );
  }

  Widget _stageRow(int index) {
    final stage = studioStages[index];
    final state = _stageState(index);
    final (fg, bg, icon) = switch (state) {
      'done' => (AppColors.success, AppColors.successSurface, AppIcons.done),
      'failed' => (AppColors.danger, AppColors.errorSurface, AppIcons.close),
      'active' => (AppColors.brand, AppColors.brandSurface, null),
      _ => (AppColors.textMuted, AppColors.neutralSurface, null),
    };
    return Container(
      margin: const EdgeInsets.only(bottom: 6),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: state == 'active' ? AppColors.brandSurface.withValues(alpha: 0.75) : AppColors.white.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(13),
        border: Border.all(color: state == 'active' ? AppColors.brand.withValues(alpha: 0.45) : AppColors.border),
      ),
      child: Row(
        children: [
          Container(
            width: 24,
            height: 24,
            decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: state == 'active'
                ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.brand))
                : state == 'pending'
                    ? Container(width: 6, height: 6, decoration: BoxDecoration(color: fg, shape: BoxShape.circle))
                    : Icon(icon, size: 14, color: fg),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(stage.label, style: AppText.sans(12.5, weight: state == 'active' ? FontWeight.w700 : FontWeight.w600)),
                Text(
                  state == 'done' ? 'Complete' : state == 'failed' ? 'Failed' : state == 'active' ? 'In progress' : 'Waiting',
                  style: AppText.caption(10.5, color: AppColors.textMuted),
                ),
              ],
            ),
          ),
          Text('${index + 1}'.padLeft(2, '0'), style: _monoStyle.copyWith(fontSize: 10, color: AppColors.textFaint)),
        ],
      ),
    );
  }
}

class StudioBuildResultPanel extends StatefulWidget {
  const StudioBuildResultPanel({
    super.key,
    required this.job,
    required this.iconPreviewUrl,
    required this.localIconBytes,
    required this.downloading,
    required this.rebuilding,
    required this.onDownload,
    required this.onRebuild,
    required this.onPublish,
    required this.onNewBuild,
  });

  final StudioBuildJob job;
  final String? iconPreviewUrl;
  final Uint8List? localIconBytes;
  final bool downloading;
  final bool rebuilding;
  final VoidCallback onDownload;
  final VoidCallback onRebuild;
  final VoidCallback onPublish;
  final VoidCallback onNewBuild;

  @override
  State<StudioBuildResultPanel> createState() => _StudioBuildResultPanelState();
}

class _StudioBuildResultPanelState extends State<StudioBuildResultPanel> {
  bool _copied = false;

  Future<void> _copySha() async {
    final sha = widget.job.displaySha256;
    if (sha.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: sha));
    if (!mounted) return;
    setState(() => _copied = true);
    Future<void>.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => _copied = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    final job = widget.job;
    final result = job.result;
    final minSdk = result?.minSdk ?? job.apkMinSdk ?? 24;
    final targetSdk = result?.targetSdk ?? job.apkTargetSdk;
    final permissions = result?.permissions ?? job.apkPermissions;
    final sha = job.displaySha256;
    return Column(
      children: [
        GlassPanel(
          padding: const EdgeInsets.all(AppSpacing.md),
          radius: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(22),
                    child: Container(
                      width: 84,
                      height: 84,
                      color: AppColors.ink,
                      alignment: Alignment.center,
                      child: widget.localIconBytes != null
                          ? Image.memory(widget.localIconBytes!, fit: BoxFit.cover, width: 84, height: 84)
                          : widget.iconPreviewUrl != null
                              ? Image.network(widget.iconPreviewUrl!, fit: BoxFit.cover, width: 84, height: 84, errorBuilder: (_, _, _) => _letter(job))
                              : _letter(job),
                    ),
                  ),
                  const SizedBox(width: 13),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('BUILD COMPLETED', style: AppText.label(10.5, color: AppColors.brand)),
                        const SizedBox(height: 3),
                        Text(job.displayName, style: AppText.serif(22, weight: FontWeight.w600)),
                        const SizedBox(height: 2),
                        Text(job.displayPackage, style: _monoStyle),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            const StudioStatusPill(status: 'succeeded'),
                            const StudioPill(text: 'Signed release'),
                            StudioPill(text: 'Android $minSdk+'),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  _FactTile(label: 'Version', value: '${job.displayVersion} (code ${job.displayVersionCode})'),
                  _FactTile(label: 'APK size', value: formatSize(job.displaySize)),
                  _FactTile(label: 'Build date', value: formatStudioDateTime(job.completedAt)),
                  _FactTile(label: 'Duration', value: formatStudioDuration(result?.durationMs ?? job.durationMs)),
                  _FactTile(label: 'Android support', value: '$minSdk+${targetSdk != null ? ' · target $targetSdk' : ''}'),
                  _FactTile(
                    label: 'Permissions',
                    value: permissions.isEmpty ? 'None requested' : permissions.map((p) => p.split('.').last).join(', '),
                  ),
                  const _FactTile(label: 'Build status', value: 'Completed'),
                  _FactTile(label: 'Entry point', value: result?.entryPath ?? job.entryPath ?? 'index.html'),
                ],
              ),
              if (sha.isNotEmpty) ...[
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(11),
                  decoration: BoxDecoration(
                    color: AppColors.textPrimary.withValues(alpha: 0.035),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('SHA-256 CHECKSUM', style: AppText.label(10, color: AppColors.textMuted)),
                            const SizedBox(height: 3),
                            Text(sha, style: _monoStyle.copyWith(fontSize: 10.5)),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      GlassButton(
                        text: _copied ? 'Copied' : 'Copy',
                        icon: const Icon(AppIcons.copy),
                        style: GlassButtonStyle.secondary,
                        width: 96,
                        height: 38,
                        onPressed: _copySha,
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 14),
              GlassButton(
                text: widget.downloading ? 'Preparing secure download…' : 'Download APK & install',
                icon: const Icon(AppIcons.install),
                onPressed: widget.downloading ? null : widget.onDownload,
              ),
              const SizedBox(height: 8),
              GlassButton(
                text: 'Publish on Elvett',
                icon: const Icon(AppIcons.openExternal),
                style: GlassButtonStyle.secondary,
                onPressed: widget.onPublish,
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  GlassButton(
                    text: widget.rebuilding ? 'Rebuilding…' : 'Rebuild',
                    icon: const Icon(AppIcons.retry),
                    style: GlassButtonStyle.secondary,
                    width: 160,
                    height: 44,
                    onPressed: widget.rebuilding ? null : widget.onRebuild,
                  ),
                  GlassButton(
                    text: 'New build',
                    style: GlassButtonStyle.secondary,
                    width: 140,
                    height: 44,
                    onPressed: widget.onNewBuild,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                'Downloads use a short-lived signed URL. The APK is built with a real Android SDK and Gradle, signed with the production key and validated before storage.',
                style: AppText.caption(11, color: AppColors.textMuted),
              ),
            ],
          ),
        ),
        if (job.logs.isNotEmpty) ...[
          const SizedBox(height: 12),
          GlassPanel(
            padding: const EdgeInsets.all(AppSpacing.md),
            radius: 22,
            child: Theme(
              data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
              child: ExpansionTile(
                tilePadding: EdgeInsets.zero,
                childrenPadding: const EdgeInsets.only(top: 4),
                title: Text('View build logs (${job.logs.length})', style: AppText.sans(13, weight: FontWeight.w700)),
                children: [StudioLogsPanel(logs: job.logs, maxHeight: 220, title: '')],
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _letter(StudioBuildJob job) => Text(
        job.displayName.isEmpty ? 'A' : job.displayName.substring(0, 1).toUpperCase(),
        style: AppText.serif(34, weight: FontWeight.w600, color: AppColors.white),
      );
}

class _FactTile extends StatelessWidget {
  const _FactTile({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(minWidth: 140),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: AppColors.textPrimary.withValues(alpha: 0.035),
        borderRadius: BorderRadius.circular(13),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.toUpperCase(), style: AppText.label(9, color: AppColors.textMuted)),
          const SizedBox(height: 3),
          Text(value, style: AppText.sans(11.5, weight: FontWeight.w600)),
        ],
      ),
    );
  }
}

class StudioHistoryPanel extends StatelessWidget {
  const StudioHistoryPanel({
    super.key,
    required this.builds,
    required this.loading,
    required this.onRefresh,
    required this.onView,
    required this.onDownload,
    required this.onRebuild,
    required this.onDelete,
    required this.onNewBuild,
    this.busyId,
  });

  final List<StudioBuildSummary> builds;
  final bool loading;
  final VoidCallback onRefresh;
  final ValueChanged<StudioBuildSummary> onView;
  final ValueChanged<StudioBuildSummary> onDownload;
  final ValueChanged<StudioBuildSummary> onRebuild;
  final ValueChanged<StudioBuildSummary> onDelete;
  final VoidCallback onNewBuild;
  final String? busyId;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('BUILD HISTORY', style: AppText.label(10.5, color: AppColors.brand)),
                  const SizedBox(height: 4),
                  Text('Your past builds.', style: AppText.serif(22, weight: FontWeight.w600)),
                ],
              ),
            ),
            GlassButton(
              text: loading ? '…' : 'Refresh',
              icon: const Icon(AppIcons.retry),
              style: GlassButtonStyle.secondary,
              width: 108,
              height: 40,
              onPressed: loading ? null : onRefresh,
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (loading && builds.isEmpty)
          const GlassPanel(
            padding: EdgeInsets.all(AppSpacing.lg),
            radius: 22,
            child: Center(child: CircularProgressIndicator()),
          )
        else if (builds.isEmpty)
          GlassPanel(
            padding: const EdgeInsets.all(AppSpacing.lg),
            radius: 22,
            child: Column(
              children: [
                const Icon(AppIcons.empty, size: 34, color: AppColors.textMuted),
                const SizedBox(height: 8),
                Text('No builds yet.', style: AppText.serif(18, weight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text(
                  'Upload a ZIP with index.html and assets to create your first signed APK.',
                  textAlign: TextAlign.center,
                  style: AppText.caption(12, color: AppColors.textMuted),
                ),
                const SizedBox(height: 12),
                GlassButton(text: 'Start a build', icon: const Icon(AppIcons.upload), width: 200, height: 46, onPressed: onNewBuild),
              ],
            ),
          )
        else
          for (final build in builds)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _HistoryCard(
                item: build,
                busy: busyId == build.id,
                onView: () => onView(build),
                onDownload: () => onDownload(build),
                onRebuild: () => onRebuild(build),
                onDelete: () => onDelete(build),
              ),
            ),
      ],
    );
  }
}

class _HistoryCard extends StatelessWidget {
  const _HistoryCard({
    required this.item,
    required this.busy,
    required this.onView,
    required this.onDownload,
    required this.onRebuild,
    required this.onDelete,
  });

  final StudioBuildSummary item;
  final bool busy;
  final VoidCallback onView;
  final VoidCallback onDownload;
  final VoidCallback onRebuild;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final active = item.isActive;
    final uploading = item.isUploading;
    return GlassPanel(
      padding: const EdgeInsets.all(14),
      radius: 20,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(color: AppColors.ink, borderRadius: BorderRadius.circular(13)),
                alignment: Alignment.center,
                child: Text(
                  item.appName.isEmpty ? 'A' : item.appName.substring(0, 1).toUpperCase(),
                  style: AppText.serif(18, weight: FontWeight.w600, color: AppColors.white),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(child: Text(item.appName, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.serif(17, weight: FontWeight.w600))),
                        const SizedBox(width: 6),
                        StudioStatusPill(status: item.status),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(item.packageName.isEmpty ? 'Package not set' : item.packageName, style: _monoStyle),
                    const SizedBox(height: 5),
                    Text(
                      'Project: ${item.projectName} · v${item.versionName.isEmpty ? '—' : item.versionName} (code ${item.versionCode})',
                      style: AppText.caption(11, color: AppColors.textMuted),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${formatStudioDateTime(item.completedAt ?? item.createdAt)} · ${formatSize(item.artifactSize ?? 0)} · ${formatStudioDuration(item.durationMs)}',
                      style: AppText.caption(11, color: AppColors.textMuted),
                    ),
                    if (item.status == 'failed' && (item.errorMessage ?? '').isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(color: AppColors.errorSurface, borderRadius: BorderRadius.circular(10)),
                        child: Text(item.errorMessage!, maxLines: 3, overflow: TextOverflow.ellipsis, style: AppText.caption(11, color: AppColors.danger)),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              if (!active && !uploading)
                GlassButton(
                  text: 'View',
                  style: GlassButtonStyle.secondary,
                  width: 86,
                  height: 36,
                  onPressed: busy ? null : onView,
                ),
              if (item.downloadAvailable)
                GlassButton(
                  text: 'Download',
                  style: GlassButtonStyle.secondary,
                  width: 108,
                  height: 36,
                  onPressed: busy ? null : onDownload,
                ),
              if (!active && !uploading)
                GlassButton(
                  text: 'Rebuild',
                  style: GlassButtonStyle.secondary,
                  width: 100,
                  height: 36,
                  onPressed: busy ? null : onRebuild,
                ),
              if (!active)
                GlassButton(
                  text: 'Delete',
                  style: GlassButtonStyle.danger,
                  width: 90,
                  height: 36,
                  onPressed: busy ? null : onDelete,
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class StudioPanelHeader extends StatelessWidget {
  const StudioPanelHeader({super.key, required this.kicker, required this.title, this.subtitle});
  final String kicker;
  final String title;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(kicker.toUpperCase(), style: AppText.label(10.5, color: AppColors.brand)),
        const SizedBox(height: 5),
        Text(title, style: AppText.serif(22, weight: FontWeight.w600)),
        if (subtitle != null && subtitle!.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(subtitle!, style: AppText.caption(12, color: AppColors.textMuted)),
        ],
      ],
    );
  }
}
