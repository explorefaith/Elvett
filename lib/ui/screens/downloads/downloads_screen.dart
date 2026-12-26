import 'package:flutter/material.dart';

import '../../../core/app_services.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../data/models/models.dart';
import '../../../data/repositories/download_controller.dart';
import '../../components/app_icon.dart';
import '../../components/empty_state.dart';
import '../../components/elvett_mark.dart';
import '../../components/pressable.dart';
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

  @override
  void initState() {
    super.initState();
    _downloads.addListener(_onChanged);
    _signature = _computeSignature();
    _refreshInstalled();
  }

  @override
  void dispose() {
    _downloads.removeListener(_onChanged);
    super.dispose();
  }

  String _computeSignature() => _downloads.records
      .where((r) => r.status == DownloadRecord.completed)
      .map((r) => '${r.id}:${r.packageName}:${r.localPath}')
      .join('|');

  void _onChanged() {
    if (!mounted) return;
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
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(text),
          behavior: SnackBarBehavior.floating,
          backgroundColor: AppColors.ink,
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final records = _downloads.records;
    final sorted = [...records]..sort((a, b) =>
        (b.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0))
            .compareTo(a.createdAt ?? DateTime.fromMillisecondsSinceEpoch(0)));

    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
      slivers: [
        SliverToBoxAdapter(
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const ElvettWordmark(size: 22),
                  const SizedBox(height: 16),
                  Text('Downloads', style: AppText.serif(26, weight: FontWeight.w500)),
                  const SizedBox(height: 4),
                  Text(
                    'Verified APKs are checked before the installer opens.',
                    style: AppText.caption(12, color: AppColors.muted),
                  ),
                  const SizedBox(height: 16),
                ],
              ),
            ),
          ),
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
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
            sliver: SliverList.separated(
              itemCount: sorted.length,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (context, index) => _buildRecord(sorted[index]),
            ),
          ),
        const SliverToBoxAdapter(child: SizedBox(height: 28)),
      ],
    );
  }

  Widget _buildRecord(DownloadRecord record) {
    final name = record.appName.isNotEmpty ? record.appName : record.packageName;
    final installedCode = _installed[record.packageName];
    final upToDate = installedCode != null && installedCode >= record.versionCode;
    final isRunning = record.status == DownloadRecord.running || record.status == DownloadRecord.queued;
    final isPaused = record.status == DownloadRecord.paused;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.cream,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppColors.line, width: 1),
      ),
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
                      style: AppText.caption(11, color: AppColors.muted),
                    ),
                  ],
                ),
              ),
              if (record.applicationId.isNotEmpty)
                IconButton(
                  tooltip: 'Open app page',
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.chevron_right_rounded, size: 22),
                  onPressed: () => Navigator.of(context).push(
                    ElvettPageRoute(builder: (_) => DetailsScreen(applicationId: record.applicationId)),
                  ),
                ),
            ],
          ),
          if (isRunning || isPaused) ...[
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: record.progress > 0 ? record.progress.clamp(0.0, 1.0) : null,
                minHeight: 6,
                backgroundColor: AppColors.line,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              isPaused
                  ? 'Paused · ${formatSize(record.downloadedBytes)} of ${formatSize(record.sizeBytes)}'
                  : '${formatSize(record.downloadedBytes)} of ${formatSize(record.sizeBytes)} · ${(record.progress * 100).clamp(0, 100).toStringAsFixed(0)}%',
              style: AppText.caption(11, color: AppColors.muted),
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
                color: record.status == DownloadRecord.failed ? AppColors.danger : AppColors.muted,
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
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: primary ? AppColors.ink : AppColors.white,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: primary ? AppColors.ink : AppColors.line, width: 1),
        ),
        child: Text(
          label,
          style: AppText.label(11, color: primary ? AppColors.white : AppColors.ink),
        ),
      ),
    );
  }
}
