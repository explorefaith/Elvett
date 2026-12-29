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
///
/// The header sits below the pinned toolbar so navigation actions never cover
/// the repository cover or the application title. Its content shares the same
/// centred reading column and gutter as every section below.
class ListingHeader extends StatelessWidget {
  const ListingHeader({super.key, required this.app, this.heroTag});

  /// Width of the centred reading column used by the details page.
  static const double maxWidth = 860;

  static const double _coverGap = 16;
  static const double _bottomPadding = 12;

  static double _contentWidth(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final column = math.min(width, maxWidth);
    return math.max(0, column - contentGutter(context) * 2);
  }

  /// Height of the cover card. GitHub's repository preview is 2:1, so the card
  /// follows half the available content width and never crops the title.
  static double coverHeightFor(BuildContext context) =>
      (_contentWidth(context) * 0.5).clamp(140.0, 220.0);

  static bool _compact(BuildContext context) => MediaQuery.sizeOf(context).width < 340;

  static double _iconSize(BuildContext context) => _compact(context) ? 64 : 72;

  static double _titleSize(BuildContext context) => _compact(context) ? 20 : 23;

  static int _titleLines(BuildContext context, Application? app) {
    if (app == null) return 2;
    final available = _contentWidth(context) - _iconSize(context) - 14;
    if (available <= 0) return 2;
    final scale = MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.0);
    final painter = TextPainter(
      text: TextSpan(
        text: app.name,
        style: AppText.serif(_titleSize(context), weight: FontWeight.w600, height: 1.12),
      ),
      textDirection: Directionality.of(context),
      textScaler: TextScaler.linear(scale),
      maxLines: 2,
      ellipsis: '…',
    )..layout(maxWidth: available);
    final lines = painter.computeLineMetrics().length.clamp(1, 2);
    painter.dispose();
    return lines;
  }

  static double _infoBand(BuildContext context, Application? app) {
    final scale = MediaQuery.textScalerOf(context).scale(1.0).clamp(1.0, 2.0);
    final titleHeight = _titleLines(context, app) * _titleSize(context) * 1.12 * scale;
    final developerHeight = 12.5 * 1.3 * scale;
    final ratingHeight = math.max(16.0, 12 * 1.35 * scale);
    final textHeight = titleHeight + 3 + developerHeight + 7 + ratingHeight;
    return math.max(_iconSize(context), textHeight) + 8;
  }

  /// Height the app bar needs so the cover, icon, title and rating fit without
  /// clipping at any text scale. Excludes the status-bar inset, which
  /// [SliverAppBar] adds itself.
  static double heightFor(BuildContext context, {Application? app}) {
    return kToolbarHeight +
        coverHeightFor(context) +
        _coverGap +
        _infoBand(context, app) +
        _bottomPadding;
  }

  final Application app;

  /// Shared-element tag matching the discovery card that opened this page.
  final String? heroTag;

  @override
  Widget build(BuildContext context) {
    final side = contentGutter(context);
    final cover = coverHeightFor(context);
    final compact = _compact(context);
    final iconSize = _iconSize(context);
    final top = MediaQuery.paddingOf(context).top;
    return ColoredBox(
      color: AppColors.surface,
      child: Padding(
        padding: EdgeInsets.only(top: top + kToolbarHeight),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: maxWidth),
            child: Padding(
              padding: EdgeInsets.fromLTRB(side, 0, side, _bottomPadding),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    height: cover,
                    width: double.infinity,
                    clipBehavior: Clip.antiAlias,
                    decoration: BoxDecoration(
                      color: AppColors.glassTint,
                      borderRadius: BorderRadius.circular(AppRadius.lg),
                      border: Border.all(color: AppColors.lineSoft),
                    ),
                    child: AppArtwork(app: app, iconScale: 0.5),
                  ),
                  const SizedBox(height: _coverGap),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppIcon(
                        url: app.displayIcon,
                        name: app.name,
                        size: iconSize,
                        radiusRatio: 0.24,
                        heroTag: heroTag,
                      ),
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
                              style: AppText.serif(_titleSize(context), weight: FontWeight.w600, height: 1.12),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              app.developerName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppText.sans(12.5, weight: FontWeight.w500, color: AppColors.textMuted, height: 1.3),
                            ),
                            const SizedBox(height: 7),
                            Row(
                              children: [
                                Flexible(
                                  child: app.hasRatings
                                      ? RatingSummary(average: app.displayRating, count: app.displayRatingCount)
                                      : Text(
                                          'No ratings yet',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: AppText.sans(12, weight: FontWeight.w500, color: AppColors.textPrimary),
                                        ),
                                ),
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
                ],
              ),
            ),
          ),
        ),
      ),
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
      padding: const EdgeInsets.fromLTRB(10, 16, 10, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final scale = MediaQuery.textScalerOf(context).scale(1.0);
              final compact = constraints.maxWidth < 300 || scale > 1.35;
              if (!compact) {
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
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
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [stats[0], const _Divider(), stats[1]]),
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: Divider(height: 1, color: AppColors.lineSoft),
                  ),
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [stats[2], const _Divider(), stats[3]]),
                ],
              );
            },
          ),
          if (app.hasDemoStats) ...[
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
              decoration: BoxDecoration(
                color: AppColors.brandSurface.withValues(alpha: 0.6),
                borderRadius: BorderRadius.circular(AppRadius.sm),
                border: Border.all(color: AppColors.brand.withValues(alpha: 0.12)),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SampleBadge(label: 'Sample data'),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Text(
                      'These figures are illustrative preview data, not real user activity.',
                      style: AppText.sans(11.5, weight: FontWeight.w500, color: AppColors.textSecondary, height: 1.4),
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
        padding: const EdgeInsets.symmetric(horizontal: 4),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 30,
              height: 30,
              decoration: const BoxDecoration(
                color: AppColors.brandSurface,
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: Icon(icon, size: 15, color: AppColors.brand),
            ),
            const SizedBox(height: 8),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                value,
                maxLines: 1,
                style: AppText.serif(20, weight: FontWeight.w600, height: 1.1),
              ),
            ),
            const SizedBox(height: 3),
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
    return const Padding(
      padding: EdgeInsets.only(top: 4),
      child: SizedBox(
        width: 1,
        height: 48,
        child: ColoredBox(color: AppColors.lineSoft),
      ),
    );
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
          if (index > 0) const SizedBox(height: 12),
          if (blocks[index].isBullet)
            Padding(
              padding: const EdgeInsetsDirectional.only(start: AppSpacing.xxs),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.only(top: 9),
                    child: Icon(Icons.circle, size: 5, color: AppColors.brand),
                  ),
                  const SizedBox(width: 11),
                  Expanded(
                    child: Text(
                      blocks[index].text,
                      style: AppText.sans(14, color: AppColors.textSecondary, height: 1.6),
                    ),
                  ),
                ],
              ),
            )
          else
            Text(
              blocks[index].text,
              style: AppText.sans(14.5, color: AppColors.textSecondary, height: 1.62),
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
    return LayoutBuilder(
      builder: (context, constraints) {
        final twoColumn = constraints.maxWidth >= 560;
        if (!twoColumn) {
          return GlassCard(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: Column(
              children: [
                for (var index = 0; index < features.length; index += 1) ...[
                  if (index > 0) const Divider(height: 1, color: AppColors.lineSoft),
                  _FeatureRow(text: features[index]),
                ],
              ],
            ),
          );
        }
        const gap = 16.0;
        final cardWidth = (constraints.maxWidth - AppSpacing.cardPadding.horizontal - gap) / 2;
        return GlassCard(
          child: Wrap(
            spacing: gap,
            runSpacing: 14,
            children: [
              for (final feature in features)
                SizedBox(width: math.max(0, cardWidth), child: _FeatureRow(text: feature, padded: false)),
            ],
          ),
        );
      },
    );
  }
}

class _FeatureRow extends StatelessWidget {
  const _FeatureRow({required this.text, this.padded = true});

  final String text;
  final bool padded;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: padded ? 11 : 0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 26,
            height: 26,
            decoration: const BoxDecoration(color: AppColors.brandSurface, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: const Icon(AppIcons.feature, size: 15, color: AppColors.brand),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Text(
                text,
                style: AppText.sans(13.5, color: AppColors.ink, height: 1.45),
              ),
            ),
          ),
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

/// A refined, quiet card for listing details.
///
/// The page already sits on white, so these surfaces use a hairline border and
/// one soft shadow instead of the heavier liquid-glass gradient. That keeps
/// the reading sections calm and consistent with each other.
class GlassCard extends StatelessWidget {
  const GlassCard({super.key, required this.child, this.padding = AppSpacing.cardPadding});

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        border: Border.all(color: AppColors.lineSoft),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0A141414),
            blurRadius: 18,
            offset: Offset(0, 8),
            spreadRadius: -8,
          ),
        ],
      ),
      child: Padding(padding: padding, child: child),
    );
  }
}

/// Copies [text] to the clipboard.
Future<void> copyText(String text) => Clipboard.setData(ClipboardData(text: text));
