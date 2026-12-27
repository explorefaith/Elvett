import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../data/models/models.dart';
import '../../components/app_icon.dart';
import '../../components/glass_panel.dart';
import '../../components/rating_summary.dart';
import '../../components/sample_badge.dart';

/// The parts of a listing page, in reading order.
///
/// Everything here shows what is stored: the developer's own description, the
/// facts read from the APK, the GitHub profile behind the developer, and the
/// figures, labelled when they are sample data.

/// Artwork, icon, name and rating at the top of the page.
class ListingHeader extends StatelessWidget {
  const ListingHeader({super.key, required this.app});

  final Application app;

  @override
  Widget build(BuildContext context) {
    final graphic = app.featureGraphicUrl ?? '';
    return Stack(
      fit: StackFit.expand,
      children: [
        if (graphic.isNotEmpty)
          CachedNetworkImage(
            imageUrl: graphic,
            fit: BoxFit.cover,
            placeholder: (_, __) => const ColoredBox(color: AppColors.bronzeSoft),
            errorWidget: (_, __, ___) => const ColoredBox(color: AppColors.bronzeSoft),
          )
        else
          const DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [AppColors.bronzeSoft, AppColors.cream],
              ),
            ),
          ),
        const DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Colors.transparent, Color(0xE6FFFFFF), AppColors.white],
              stops: [0.1, 0.92, 1],
            ),
          ),
        ),
        Align(
          alignment: Alignment.bottomLeft,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                AppIcon(url: app.displayIcon, name: app.name, size: 76, radiusRatio: 0.24),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        app.name,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.serif(22, weight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        app.developerName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.caption(12, color: AppColors.muted),
                      ),
                      const SizedBox(height: 7),
                      Row(
                        children: [
                          if (app.hasRatings) ...[
                            Flexible(
                              child: RatingSummary(average: app.displayRating, count: app.displayRatingCount),
                            ),
                          ] else
                            Text('No ratings yet', style: AppText.sans(12, color: AppColors.ink)),
                          if (app.hasDemoStats) ...[
                            const SizedBox(width: 8),
                            const SampleBadge(dense: true),
                          ],
                        ],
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

/// The four figures people look for first.
class ListingStats extends StatelessWidget {
  const ListingStats({super.key, required this.app});

  final Application app;

  @override
  Widget build(BuildContext context) {
    final rating = app.displayRating;
    return GlassCard(
      padding: const EdgeInsets.fromLTRB(8, 14, 8, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _Stat(
                value: app.hasRatings ? rating.toStringAsFixed(1) : '—',
                caption: app.hasRatings ? _count(app.displayRatingCount, 'rating') : 'Not rated yet',
                icon: Icons.star_rounded,
              ),
              const _Divider(),
              _Stat(
                value: formatCount(app.displayDownloads),
                caption: _count(app.displayDownloads, 'download'),
                icon: Icons.download_rounded,
              ),
              const _Divider(),
              _Stat(
                value: formatCount(app.favouriteCount),
                caption: _count(app.favouriteCount, 'saved'),
                icon: Icons.bookmark_rounded,
              ),
              const _Divider(),
              _Stat(value: formatSize(app.downloadSize), caption: 'download size', icon: Icons.inventory_2_outlined),
            ],
          ),
          if (app.hasDemoStats) ...[
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.only(left: 6, top: 1),
                  child: SampleBadge(label: 'Sample data'),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'These figures are illustrative preview data, not real user activity.',
                    style: AppText.sans(11.5, weight: FontWeight.w500, color: AppColors.muted, height: 1.4),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  static String _count(int value, String noun) => '$value ${value == 1 ? noun : '${noun}s'}';
}

class _Stat extends StatelessWidget {
  const _Stat({required this.value, required this.caption, required this.icon});

  final String value;
  final String caption;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Icon(icon, size: 16, color: AppColors.bronze),
          const SizedBox(height: 5),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppText.serif(19, weight: FontWeight.w600),
          ),
          const SizedBox(height: 2),
          Text(
            caption,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: AppText.caption(10.5, color: AppColors.muted),
          ),
        ],
      ),
    );
  }
}

class _Divider extends StatelessWidget {
  const _Divider();

  @override
  Widget build(BuildContext context) {
    return Container(width: 1, height: 40, color: AppColors.line);
  }
}

/// The developer's own prose. Lines that start with a bullet are set as a list.
class ListingDescription extends StatelessWidget {
  const ListingDescription({super.key, required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final blocks = _parse(text);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var index = 0; index < blocks.length; index += 1) ...[
          if (index > 0) const SizedBox(height: 10),
          if (blocks[index].isBullet)
            Padding(
              padding: const EdgeInsets.only(left: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.only(top: 7),
                    child: Icon(Icons.circle, size: 5, color: AppColors.bronze),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      blocks[index].text,
                      style: AppText.sans(13.5, color: AppColors.inkSoft, height: 1.5),
                    ),
                  ),
                ],
              ),
            )
          else
            Text(
              blocks[index].text,
              style: AppText.sans(14, color: AppColors.inkSoft, height: 1.55),
            ),
        ],
      ],
    );
  }

  static List<_Block> _parse(String text) {
    final blocks = <_Block>[];
    final paragraph = <String>[];
    void flush() {
      if (paragraph.isNotEmpty) {
        blocks.add(_Block(paragraph.join(' '), false));
        paragraph.clear();
      }
    }

    for (final raw in text.split('\n')) {
      final line = raw.trim();
      if (line.isEmpty) {
        flush();
      } else if (line.startsWith('•') || line.startsWith('- ') || line.startsWith('* ')) {
        flush();
        blocks.add(_Block(line.substring(1).trim(), true));
      } else {
        paragraph.add(line);
      }
    }
    flush();
    return blocks;
  }
}

class _Block {
  const _Block(this.text, this.isBullet);

  final String text;
  final bool isBullet;
}

class FeatureList extends StatelessWidget {
  const FeatureList({super.key, required this.features});

  final List<String> features;

  @override
  Widget build(BuildContext context) {
    return GlassCard(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Column(
        children: [
          for (var index = 0; index < features.length; index += 1) ...[
            if (index > 0) const Divider(height: 1, color: AppColors.lineSoft),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 9),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.only(top: 1.5),
                    child: Icon(Icons.check_circle_outline_rounded, size: 16, color: AppColors.bronze),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      features[index],
                      style: AppText.sans(13.5, color: AppColors.ink, height: 1.45),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class TagRow extends StatelessWidget {
  const TagRow({super.key, required this.labels, required this.onTag});

  final List<String> labels;
  final ValueChanged<String> onTag;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final label in labels)
          PressableChip(label: label, onTap: () => onTag(label)),
      ],
    );
  }
}

/// A small outlined chip; used for tags and links.
class PressableChip extends StatelessWidget {
  const PressableChip({super.key, required this.label, required this.onTap, this.icon});

  final String label;
  final VoidCallback? onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
        decoration: BoxDecoration(
          color: AppColors.cream,
          borderRadius: BorderRadius.circular(13),
          border: Border.all(color: AppColors.faint.withValues(alpha: 0.55)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 13, color: AppColors.bronze),
              const SizedBox(width: 5),
            ],
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.caption(11.5, color: AppColors.ink).copyWith(fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}

/// The release notes of the current version.
class WhatsNewCard extends StatefulWidget {
  const WhatsNewCard({
    super.key,
    required this.versionName,
    required this.notes,
    this.date,
    this.downloadSize = 0,
  });

  final String versionName;
  final String notes;
  final DateTime? date;
  final int downloadSize;

  @override
  State<WhatsNewCard> createState() => _WhatsNewCardState();
}

class _WhatsNewCardState extends State<WhatsNewCard> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final date = widget.date;
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(widget.versionName, style: AppText.sans(14, weight: FontWeight.w700)),
              const SizedBox(width: 8),
              Text('Latest', style: AppText.label(9.5, color: AppColors.bronze).copyWith(letterSpacing: 0.4)),
              const Spacer(),
              Text(
                [
                  if (date != null) formatDate(date),
                  if (widget.downloadSize > 0) formatSize(widget.downloadSize),
                ].join(' · '),
                style: AppText.caption(11, color: AppColors.muted),
              ),
            ],
          ),
          const SizedBox(height: 8),
          AnimatedSize(
            duration: const Duration(milliseconds: 220),
            alignment: Alignment.topCenter,
            child: Text(
              widget.notes,
              maxLines: _expanded ? null : 5,
              overflow: _expanded ? TextOverflow.visible : TextOverflow.ellipsis,
              style: AppText.sans(13, color: AppColors.inkSoft, height: 1.5),
            ),
          ),
          TextButton(
            style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 32), tapTargetSize: MaterialTapTargetSize.shrinkWrap),
            onPressed: () => setState(() => _expanded = !_expanded),
            child: Text(_expanded ? 'Show less' : 'Read more'),
          ),
        ],
      ),
    );
  }
}

/// Who made the app, with the picture and profile GitHub publishes for them.
class DeveloperProfileCard extends StatelessWidget {
  const DeveloperProfileCard({super.key, required this.app, required this.onOpenUrl});

  final Application app;
  final ValueChanged<String?> onOpenUrl;

  @override
  Widget build(BuildContext context) {
    final developer = app.developer;
    final avatar = (developer?.avatarUrl ?? '').trim();
    final profile = developer?.githubProfileUrl;
    final website = app.websiteUrl;
    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ClipOval(
                child: SizedBox(
                  width: 60,
                  height: 60,
                  child: avatar.isEmpty
                      ? ColoredBox(color: AppColors.bronzeSoft, child: Center(child: _initial(app.developerName)))
                      : CachedNetworkImage(
                          imageUrl: avatar,
                          fit: BoxFit.cover,
                          fadeInDuration: const Duration(milliseconds: 180),
                          placeholder: (_, __) => ColoredBox(
                            color: AppColors.bronzeSoft,
                            child: Center(child: _initial(app.developerName)),
                          ),
                          errorWidget: (_, __, ___) => ColoredBox(
                            color: AppColors.bronzeSoft,
                            child: Center(child: _initial(app.developerName)),
                          ),
                        ),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      app.developerName,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.serif(18, weight: FontWeight.w600),
                    ),
                    if ((developer?.githubUsername ?? '').isNotEmpty) ...[
                      const SizedBox(height: 1),
                      Text(
                        '@${developer!.githubUsername}',
                        style: AppText.caption(11.5, color: AppColors.muted),
                      ),
                    ],
                    const SizedBox(height: 5),
                    Text(
                      (developer?.description ?? '').trim().isNotEmpty
                          ? developer!.description!.trim()
                          : 'Open-source developer on GitHub.',
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.sans(12.5, color: AppColors.inkSoft, height: 1.45),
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
              if ((profile ?? '').isNotEmpty)
                PressableChip(
                  label: 'GitHub profile',
                  icon: Icons.open_in_new_rounded,
                  onTap: () => onOpenUrl(profile),
                ),
              if ((website ?? '').isNotEmpty)
                PressableChip(
                  label: 'Website',
                  icon: Icons.language_rounded,
                  onTap: () => onOpenUrl(website),
                ),
              if ((app.githubRepoFullName ?? '').isNotEmpty)
                PressableChip(
                  label: 'Source code',
                  icon: Icons.code_rounded,
                  onTap: () => onOpenUrl('https://github.com/${app.githubRepoFullName}'),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _initial(String name) => Text(
        name.trim().isEmpty ? 'E' : name.trim()[0].toUpperCase(),
        style: AppText.serif(24, weight: FontWeight.w600, color: AppColors.bronze),
      );
}

/// Facts read from the APK itself.
class CompatibilityCard extends StatelessWidget {
  const CompatibilityCard({
    super.key,
    required this.app,
    required this.currentVersion,
    required this.onOpenUrl,
    required this.onCopy,
  });

  final Application app;
  final ApplicationVersion? currentVersion;
  final ValueChanged<String?> onOpenUrl;
  final VoidCallback onCopy;

  @override
  Widget build(BuildContext context) {
    final abis = app.abiList.map(abiLabel).join(', ');
    final repo = app.githubRepoFullName ?? '';
    final checksum = currentVersion?.sha256?.isNotEmpty == true ? currentVersion!.sha256! : (app.sha256 ?? '');
    return GlassCard(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Column(
        children: [
          InfoRow(label: 'Version', value: app.versionName, emphasized: true),
          InfoRow(
            label: 'Released',
            value: formatDate(currentVersion?.releaseDate ?? app.releaseDate ?? app.updatedDate),
          ),
          InfoRow(label: 'Size', value: formatSize(app.downloadSize)),
          InfoRow(label: 'Requires', value: 'Android ${androidVersionName(app.minSdk)} or newer'),
          if (abis.isNotEmpty) InfoRow(label: 'Built for', value: abis),
          InfoRow(label: 'Category', value: app.categoryName),
          InfoRow(label: 'Type', value: app.isFree ? '${app.isGame ? 'Game' : 'App'}, free' : (app.isGame ? 'Game' : 'App')),
          InfoRow(label: 'Package', value: app.packageName, selectable: true),
          if (app.permissions.isNotEmpty) _PermissionsRow(permissions: app.permissions),
          if (checksum.isNotEmpty)
            InfoRow(
              label: 'SHA-256',
              value: shortHash(checksum),
              trailing: IconButton(
                tooltip: 'Copy checksum',
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.copy_rounded, size: 16, color: AppColors.muted),
                onPressed: onCopy,
              ),
            ),
          if (repo.isNotEmpty || (app.privacyPolicyUrl ?? '').isNotEmpty) ...[
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 8),
              child: Divider(height: 1, color: AppColors.lineSoft),
            ),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (repo.isNotEmpty)
                  PressableChip(
                    label: repo,
                    icon: Icons.code_rounded,
                    onTap: () => onOpenUrl('https://github.com/$repo'),
                  ),
                if ((app.privacyPolicyUrl ?? '').isNotEmpty)
                  PressableChip(
                    label: 'Privacy policy',
                    icon: Icons.privacy_tip_outlined,
                    onTap: () => onOpenUrl(app.privacyPolicyUrl),
                  ),
              ],
            ),
            const SizedBox(height: 4),
          ],
        ],
      ),
    );
  }
}

class InfoRow extends StatelessWidget {
  const InfoRow({super.key, required this.label, required this.value, this.emphasized = false, this.selectable = false, this.trailing});

  final String label;
  final String value;
  final bool emphasized;
  final bool selectable;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final style = AppText.sans(12.5, weight: emphasized ? FontWeight.w700 : FontWeight.w500, color: AppColors.ink);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 108,
            child: Padding(
              padding: const EdgeInsets.only(top: 1),
              child: Text(label, style: AppText.caption(12, color: AppColors.muted)),
            ),
          ),
          Expanded(
            child: selectable
                ? SelectableText(value, textAlign: TextAlign.right, style: style)
                : Text(value, textAlign: TextAlign.right, style: style),
          ),
          if (trailing != null) trailing!,
        ],
      ),
    );
  }
}

class _PermissionsRow extends StatefulWidget {
  const _PermissionsRow({required this.permissions});

  final List<String> permissions;

  @override
  State<_PermissionsRow> createState() => _PermissionsRowState();
}

class _PermissionsRowState extends State<_PermissionsRow> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final count = widget.permissions.length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        InkWell(
          onTap: () => setState(() => _open = !_open),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 7),
            child: Row(
              children: [
                SizedBox(
                  width: 108,
                  child: Text('Permissions', style: AppText.caption(12, color: AppColors.muted)),
                ),
                Expanded(
                  child: Text(
                    _open ? 'Hide' : '$count requested',
                    textAlign: TextAlign.right,
                    style: AppText.sans(12.5, weight: FontWeight.w500, color: AppColors.ink),
                  ),
                ),
                Icon(_open ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 18, color: AppColors.muted),
              ],
            ),
          ),
        ),
        AnimatedSize(
          duration: const Duration(milliseconds: 200),
          alignment: Alignment.topCenter,
          child: _open
              ? Padding(
                  padding: const EdgeInsets.only(left: 16, bottom: 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      for (final permission in widget.permissions)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 1.5),
                          child: SelectableText(
                            permission,
                            style: AppText.sans(11.5, color: AppColors.inkSoft, height: 1.4),
                          ),
                        ),
                    ],
                  ),
                )
              : const SizedBox(width: double.infinity),
        ),
      ],
    );
  }
}

/// A card that is real glass: a translucent fill that blurs whatever is behind it.
class GlassCard extends StatelessWidget {
  const GlassCard({super.key, required this.child, this.padding = const EdgeInsets.all(16)});

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return GlassPanel(
      padding: padding,
      color: const Color(0xA6FFFFFF),
      borderColor: AppColors.glassRim,
      blur: true,
      radius: 20,
      elevation: 0.5,
      child: child,
    );
  }
}

/// Copies [text] to the clipboard.
Future<void> copyText(String text) => Clipboard.setData(ClipboardData(text: text));
