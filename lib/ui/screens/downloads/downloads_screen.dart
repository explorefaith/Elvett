import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_scroll.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/utils/haptics.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/download_controller.dart';
import '../../components/app_icon.dart';
import '../../components/empty_state.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_progress.dart';
import '../../components/glass_snackbar.dart';
import '../../components/liquid_glass.dart';
import '../../components/pressable.dart';
import '../../components/sticky_header.dart';
import '../details/details_screen.dart';

class DownloadsScreen extends StatefulWidget {
  const DownloadsScreen({super.key});

  @override
  State<DownloadsScreen> createState() => _DownloadsScreenState();
}

class _DownloadsScreenState extends State<DownloadsScreen> {
  final DownloadController _downloads = AppServices.instance.downloads;
  final Map<String, int?> _installed = {};
  String _signature = '';
  int _completedCount = 0;

  @override
  void initState() {
    super.initState();
    _downloads.addListener(_onChanged);
    _signature = _computeSignature();
    _completedCount = _downloads.records.where((r) => r.status == DownloadRecord.completed).length;
    _refreshInstalled();
  }

  @override
  void dispose() {
    _downloads.removeListener(_onChanged);
    super.dispose();
  }

  String _computeSignature() => _downloads.records
      .where((r) => r.status == DownloadRecord.completed)
      .map((r) => '${r.id}:${r.packageName}:${r.localPath}:${r.message ?? ''}')
      .join('|');

  void _onChanged() {
    if (!mounted) return;
    final completed = _downloads.records.where((r) => r.status == DownloadRecord.completed).length;
    if (completed > _completedCount) AppHaptics.success();
    _completedCount = completed;
    final next = _computeSignature();
    final changed = next != _signature;
    _signature = next;
    setState(() {});
    if (changed) _refreshInstalled();
  }

  Future<void> _refreshInstalled() async {
    final bridge = AppServices.instance.nativeBridge;
    final packages = _downloads.records
        .where((r) => r.packageName.isNotEmpty)
        .map((r) => r.packageName)
        .toSet();
    final next = <String, int?>{};
    for (final packageName in packages) {
      next[packageName] = await bridge.installedVersionCode(packageName);
    }
    if (!mounted) return;
    setState(() {
      _installed
        ..clear()
        ..addAll(next);
    });
  }

  void _toast(String text) {
    if (!mounted) return;
    showGlassSnackBar(context, text);
  }

  @override
  Widget build(BuildContext context) {
    final side = pageSideInset(context);
    final records = _downloads.records;
    final sorted = [...records]..sort((a, b) =>
        (b.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0))
            .compareTo(a.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0)));

    return CustomScrollView(
      physics: appScrollPhysics,
      slivers: [
        StickyPageTitleHeader(
          title: 'Downloads',
          subtitle: 'Verified APKs, checked before install.',
          side: side,
        ),
        if (sorted.isEmpty)
          const SliverFillRemaining(
            hasScrollBody: false,
            child: EmptyState(
              title: 'No downloads yet',
              subtitle: 'Apps you choose to install will appear here.',
            ),
          )
        else
          SliverPadding(
            padding: EdgeInsets.fromLTRB(side, 4, side, 0),
            sliver: SliverList.separated(
              itemCount: sorted.length,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (context, index) => _buildRecord(sorted[index]),
            ),
          ),
        SliverToBoxAdapter(child: SizedBox(height: pageBottomInset(context, base: 24))),
      ],
    );
  }

  Widget _buildRecord(DownloadRecord record) {
    final name = record.appName.isNotEmpty ? record.appName : record.packageName;
    final installedCode = _installed[record.packageName];
    final isSelfUpdate = record.applicationId == DownloadController.selfUpdateApplicationId;
    final upToDate = !isSelfUpdate && installedCode != null && installedCode >= record.versionCode;
    final isRunning = record.status == DownloadRecord.running || record.status == DownloadRecord.queued;
    final isPaused = record.status == DownloadRecord.paused;

    return LiquidGlass(
      radius: AppRadius.lg,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              AppIcon(url: record.iconUrl, name: name, size: 48, radiusRatio: 0.26),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.sans(14, weight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'v${record.versionName} · ${formatSize(record.sizeBytes)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption(11, color: AppColors.textMuted),
                    ),
                  ],
                ),
              ),
              if (record.applicationId.isNotEmpty && !isSelfUpdate) ...[
                const SizedBox(width: 8),
                GlassIconButton(
                  icon: AppIcons.next,
                  size: 36,
                  tooltip: 'Open app page',
                  onPressed: () => Navigator.of(context).push(
                    MeowPackPageRoute(builder: (_) => DetailsScreen(applicationId: record.applicationId)),
                  ),
                ),
              ],
            ],
          ),
          if (isRunning || isPaused) ...[
            const SizedBox(height: 12),
            GlassProgressBar(value: record.progress > 0 ? record.progress.clamp(0.0, 1.0) : null),
            const SizedBox(height: 6),
            Text(
              isPaused
                  ? 'Paused · ${formatSize(record.downloadedBytes)} of ${formatSize(record.sizeBytes)}'
                  : '${formatSize(record.downloadedBytes)} of ${formatSize(record.sizeBytes)} · ${(record.progress * 100).clamp(0, 100).toStringAsFixed(0)}%',
              style: AppText.caption(11, color: AppColors.textMuted),
            ),
          ],
          if ((record.message ?? '').isNotEmpty &&
              record.status != DownloadRecord.running &&
              record.status != DownloadRecord.queued) ...[
            const SizedBox(height: 8),
            Text(
              record.message!,
              style: AppText.caption(
                11,
                color: record.status == DownloadRecord.failed ? AppColors.danger : AppColors.textMuted,
              ),
            ),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _actions(record, upToDate, name),
          ),
        ],
      ),
    );
  }

  List<Widget> _actions(DownloadRecord record, bool upToDate, String appName) {
    final actions = <Widget>[];
    switch (record.status) {
      case DownloadRecord.queued:
      case DownloadRecord.running:
        actions.add(_SmallButton(
          label: 'Pause',
          onTap: () => _downloads.pause(record.id),
        ));
        actions.add(_SmallButton(
          label: 'Cancel',
          onTap: () => _downloads.cancel(record.id),
        ));
        break;
      case DownloadRecord.paused:
        actions.add(_SmallButton(
          label: 'Resume',
          primary: true,
          onTap: () => _downloads.resume(record.id),
        ));
        actions.add(_SmallButton(
          label: 'Cancel',
          onTap: () => _downloads.cancel(record.id),
        ));
        break;
      case DownloadRecord.completed:
        if (upToDate) {
          actions.add(_SmallButton(
            label: 'Open',
            primary: true,
            onTap: () async {
              final opened = await _downloads.openInstalled(record.packageName);
              _toast(opened ? 'Opening $appName' : 'This application is not installed on this device.');
            },
          ));
        } else {
          actions.add(_SmallButton(
            label: 'Install APK',
            primary: true,
            onTap: () async {
              final message = await _downloads.install(record.id);
              _toast(message);
              await _refreshInstalled();
            },
          ));
        }
        actions.add(_SmallButton(
          label: 'Remove',
          onTap: () => _downloads.remove(record.id),
        ));
        break;
      case DownloadRecord.failed:
        actions.add(_SmallButton(
          label: 'Retry',
          primary: true,
          onTap: () => _downloads.retry(record.id),
        ));
        actions.add(_SmallButton(
          label: 'Remove',
          onTap: () => _downloads.remove(record.id),
        ));
        break;
      default:
        actions.add(_SmallButton(
          label: 'Retry',
          primary: true,
          onTap: () => _downloads.retry(record.id),
        ));
        actions.add(_SmallButton(
          label: 'Remove',
          onTap: () => _downloads.remove(record.id),
        ));
    }
    return actions;
  }
}

class _SmallButton extends StatelessWidget {
  const _SmallButton({required this.label, required this.onTap, this.primary = false});
  final String label;
  final VoidCallback onTap;
  final bool primary;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      onTap: onTap,
      child: LiquidGlass(
        radius: 16,
        tone: primary ? LiquidGlassTone.strong : LiquidGlassTone.light,
        elevated: primary,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        child: Text(
          label,
          style: AppText.label(11, color: AppColors.textPrimary),
        ),
      ),
    );
  }
}
