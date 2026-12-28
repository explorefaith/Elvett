import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/utils/haptics.dart';
import '../../../core/utils/responsive.dart';
import '../../../data/models/models.dart';
import '../../components/app_artwork.dart';
import '../../components/app_icon.dart';
import '../../components/glass_button.dart';
import '../../components/glass_icon_button.dart';
import '../../components/glass_panel.dart';
import '../../components/liquid_glass.dart';
import '../../components/pressable.dart';
import '../../components/rating_summary.dart';
import '../../components/sample_badge.dart';

/// The parts of a listing page, in reading order.
///
/// Everything here shows what is stored: the developer's own description, the
/// facts read from the APK, the GitHub profile behind the developer, and the
/// figures, labelled when they are sample data.

/// Artwork, icon, name and rating at the top of the page.
class ListingHeader extends StatelessWidget {
  const ListingHeader({super.key, required this.app, this.heroTag});

  /// Space below the cover for the icon, title and rating row. It grows with
  /// the system text scale so a wrapped title never sits over the cover.
  static double _titleBand(BuildContext context) {
    final scale = MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.0);
    return 16 + math.max(76.0, 88.0 * scale);
  }

  /// Height the header needs to show the cover whole above the title band.
  ///
  /// GitHub's repository preview is 2:1, so the cover area follows half the
  /// width (within sensible bounds) instead of cropping the image.
  static double heightFor(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    return (width * 0.5).clamp(160.0, 260.0) + _titleBand(context);
  }

  final Application app;

  /// Shared-element tag matching the discovery card that opened this page.
  final String? heroTag;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth.isFinite ? constraints.maxWidth : MediaQuery.sizeOf(context).width;
        final total = constraints.maxHeight.isFinite ? constraints.maxHeight : heightFor(context);
        final band = _titleBand(context);
        final cover = math.max(0.0, math.min(width * 0.5, total - band));
        final side = contentGutter(context);
        final compact = width < 340;
        final iconSize = compact ? 64.0 : 76.0;
        return Stack(
          fit: StackFit.expand,
          children: [
            const ColoredBox(color: AppColors.surface),
            if (cover > 0)
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                height: cover,
                child: AppArtwork(app: app, iconScale: 0.66),
              ),
            Align(
              alignment: AlignmentDirectional.bottomStart,
              child: Padding(
                padding: EdgeInsets.fromLTRB(side, 0, side, 16),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    AppIcon(url: app.displayIcon, name: app.name, size: iconSize, radiusRatio: 0.24, heroTag: heroTag),
                    SizedBox(width: compact ? 10 : 14),
                    Expanded(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            app.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: AppText.serif(compact ? 20 : 22, weight: FontWeight.w600),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            app.developerName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppText.caption(12, color: AppColors.textMuted),
                          ),
                          const SizedBox(height: 7),
                          Wrap(
                            spacing: 8,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              if (app.hasRatings)
                                RatingSummary(average: app.displayRating, count: app.displayRatingCount)
                              else
                                Text('No ratings yet', style: AppText.sans(12, color: AppColors.textPrimary)),
                              if (app.hasDemoStats) const SampleBadge(dense: true),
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
      },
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
    final stats = <Widget>[
      _Stat(
        value: app.hasRatings ? rating.toStringAsFixed(1) : '—',
        caption: app.hasRatings ? _count(app.displayRatingCount, 'rating') : 'Not rated yet',
        icon: Icons.star_rounded,
      ),
      _Stat(
        value: formatCount(app.displayDownloads),
        caption: _count(app.displayDownloads, 'download'),
        icon: AppIcons.downloadsSelected,
      ),
      _Stat(
        value: formatCount(app.favouriteCount),
        caption: _count(app.favouriteCount, 'saved'),
        icon: AppIcons.bookmarked,
      ),
      _Stat(value: formatSize(app.downloadSize), caption: 'download size', icon: Icons.inventory_2_rounded),
    ];
    return GlassCard(
      padding: const EdgeInsets.fromLTRB(8, 14, 8, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final scale = MediaQuery.textScalerOf(context).scale(1.0);
              final compact = constraints.maxWidth < 330 || scale > 1.35;
              if (!compact) {
                return Row(
                  children: [
                    stats[0],
                    const _Divider(),
                    stats[1],
                    const _Divider(),
                    stats[2],
                    const _Divider(),
                    stats[3],
                  ],
                );
              }
              return Column(
                children: [
                  Row(children: [stats[0], const _Divider(), stats[1]]),
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 10),
                    child: Divider(height: 1, color: AppColors.lineSoft),
                  ),
                  Row(children: [stats[2], const _Divider(), stats[3]]),
                ],
              );
            },
          ),
          if (app.hasDemoStats) ...[
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsetsDirectional.only(start: 6, top: 1),
                  child: SampleBadge(label: 'Sample data'),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'These figures are illustrative preview data, not real user activity.',
                    style: AppText.sans(11.5, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.4),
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
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: Column(
          children: [
            Icon(icon, size: 16, color: AppColors.brand),
            const SizedBox(height: 5),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                value,
                maxLines: 1,
                style: AppText.serif(19, weight: FontWeight.w600),
              ),
            ),
            const SizedBox(height: 2),
            Text(
              caption,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: AppText.caption(10.5, color: AppColors.textMuted).copyWith(height: 1.25),
            ),
          ],
        ),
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
              padding: const EdgeInsetsDirectional.only(start: AppSpacing.xxs),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.only(top: 7),
                    child: Icon(Icons.circle, size: 5, color: AppColors.brand),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      blocks[index].text,
                      style: AppText.sans(13.5, color: AppColors.textSecondary, height: 1.5),
                    ),
                  ),
                ],
              ),
            )
          else
            Text(
              blocks[index].text,
              style: AppText.sans(14, color: AppColors.textSecondary, height: 1.55),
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
                    child: Icon(AppIcons.feature, size: 16, color: AppColors.brand),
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
    return Pressable(
      onTap: onTap,
      haptic: HapticLevel.selection,
      scaleDown: 0.96,
      child: LiquidGlass(
        radius: 14,
        tone: LiquidGlassTone.light,
        elevated: false,
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 13, color: AppColors.brand),
              const SizedBox(width: 5),
            ],
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.caption(11.5, color: AppColors.textPrimary).copyWith(fontWeight: FontWeight.w600),
              ),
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
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(widget.versionName, style: AppText.sans(14, weight: FontWeight.w700)),
                    Text('Latest', style: AppText.label(9.5, color: AppColors.brand).copyWith(letterSpacing: 0.4)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  [
                    if (date != null) formatDate(date),
                    if (widget.downloadSize > 0) formatSize(widget.downloadSize),
                  ].join(' · '),
                  textAlign: TextAlign.end,
                  style: AppText.caption(11, color: AppColors.textMuted),
                ),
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
              style: AppText.sans(13, color: AppColors.textSecondary, height: 1.5),
            ),
          ),
          const SizedBox(height: 6),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: Semantics(
              expanded: _expanded,
              child: GlassButton(
                text: _expanded ? 'Show less' : 'Read more',
                style: GlassButtonStyle.secondary,
                width: 120,
                height: 36,
                onPressed: () => setState(() => _expanded = !_expanded),
              ),
            ),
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
              ExcludeSemantics(
                child: ClipOval(
                  child: SizedBox(
                    width: 60,
                    height: 60,
                    child: avatar.isEmpty
                        ? ColoredBox(color: AppColors.glassTint, child: Center(child: _initial(app.developerName)))
                        : CachedNetworkImage(
                            imageUrl: avatar,
                            fit: BoxFit.cover,
                            memCacheWidth: decodeWidth(context, 60, max: 256),
                            memCacheHeight: decodeWidth(context, 60, max: 256),
                            fadeInDuration: const Duration(milliseconds: 220),
                            fadeInCurve: Curves.easeOut,
                            placeholder: (_, _) => ColoredBox(
                              color: AppColors.glassTint,
                              child: Center(child: _initial(app.developerName)),
                            ),
                            errorWidget: (_, _, _) => ColoredBox(
                              color: AppColors.glassTint,
                              child: Center(child: _initial(app.developerName)),
                            ),
                          ),
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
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
                        style: AppText.caption(11.5, color: AppColors.textMuted),
                      ),
                    ],
                    const SizedBox(height: 5),
                    Text(
                      (developer?.description ?? '').trim().isNotEmpty
                          ? developer!.description!.trim()
                          : 'Open-source developer on GitHub.',
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.sans(12.5, color: AppColors.textSecondary, height: 1.45),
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
                  icon: AppIcons.openExternal,
                  onTap: () => onOpenUrl(profile),
                ),
              if ((website ?? '').isNotEmpty)
                PressableChip(
                  label: 'Website',
                  icon: AppIcons.website,
                  onTap: () => onOpenUrl(website),
                ),
              if ((app.githubRepoFullName ?? '').isNotEmpty)
                PressableChip(
                  label: 'Source code',
                  icon: AppIcons.source,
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
        style: AppText.serif(24, weight: FontWeight.w600, color: AppColors.brand),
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
              trailing: GlassIconButton(
                icon: AppIcons.copy,
                size: 34,
                tooltip: 'Copy checksum',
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
                    icon: AppIcons.source,
                    onTap: () => onOpenUrl('https://github.com/$repo'),
                  ),
                if ((app.privacyPolicyUrl ?? '').isNotEmpty)
                  PressableChip(
                    label: 'Privacy policy',
                    icon: AppIcons.privacy,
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
    final style = AppText.sans(12.5, weight: emphasized ? FontWeight.w700 : FontWeight.w500, color: AppColors.textPrimary);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final labelWidth = (constraints.maxWidth * 0.38).clamp(74.0, 108.0);
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: labelWidth,
                child: Padding(
                  padding: const EdgeInsets.only(top: 1),
                  child: Text(label, style: AppText.caption(12, color: AppColors.textMuted)),
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: selectable
                    ? SelectableText(value, textAlign: TextAlign.end, style: style)
                    : Text(value, textAlign: TextAlign.end, style: style),
              ),
              if (trailing != null) trailing!,
            ],
          );
        },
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
    return LayoutBuilder(
      builder: (context, constraints) {
        final labelWidth = (constraints.maxWidth * 0.38).clamp(74.0, 108.0);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
        Semantics(
          button: true,
          expanded: _open,
          label: 'Permissions, $count requested',
          child: InkWell(
            onTap: () {
              AppHaptics.select();
              setState(() => _open = !_open);
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 7),
              child: Row(
                children: [
                  SizedBox(
                    width: labelWidth,
                    child: Text('Permissions', style: AppText.caption(12, color: AppColors.textMuted)),
                  ),
                  Expanded(
                    child: Text(
                      _open ? 'Hide' : '$count requested',
                      textAlign: TextAlign.end,
                      style: AppText.sans(12.5, weight: FontWeight.w500, color: AppColors.textPrimary),
                    ),
                  ),
                  Icon(_open ? AppIcons.collapse : AppIcons.expand, size: 18, color: AppColors.textMuted),
                ],
              ),
            ),
          ),
        ),
        AnimatedSize(
          duration: const Duration(milliseconds: 200),
          alignment: Alignment.topCenter,
          child: _open
              ? Padding(
                  padding: const EdgeInsetsDirectional.only(start: AppSpacing.md, bottom: AppSpacing.xs),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      for (final permission in widget.permissions)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 1.5),
                          child: SelectableText(
                            permission,
                            style: AppText.sans(11.5, color: AppColors.textSecondary, height: 1.4),
                          ),
                        ),
                    ],
                  ),
                )
              : const SizedBox(width: double.infinity),
        ),
          ],
        );
      },
    );
  }
}

/// A liquid-glass card for listing details.
class GlassCard extends StatelessWidget {
  const GlassCard({super.key, required this.child, this.padding = AppSpacing.cardPadding});

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return GlassPanel(padding: padding, radius: AppRadius.lg, child: child);
  }
}

/// Copies [text] to the clipboard.
Future<void> copyText(String text) => Clipboard.setData(ClipboardData(text: text));
