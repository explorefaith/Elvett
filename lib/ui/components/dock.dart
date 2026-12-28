import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/haptics.dart';
import 'pressable.dart';
import 'liquid_glass.dart';

class GlassDock extends StatelessWidget {
  const GlassDock({
    super.key,
    required this.selectedIndex,
    required this.onChanged,
    this.visible = true,
    this.tucked = false,
    this.items = const [],
  });

  final int selectedIndex;
  final ValueChanged<int> onChanged;
  final bool visible;

  /// Gently tucks the dock down while the page is being scrolled forward,
  /// then lets it settle back once scrolling stops or reverses.
  final bool tucked;
  final List<GlassDockItem> items;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final bottom = media.viewPadding.bottom;
    final keyboard = media.viewInsets.bottom;
    final show = visible && keyboard < 60;
    final reduced = AppMotion.reduced(context);
    final duration = reduced ? Duration.zero : AppMotion.normal;
    final offset = !show
        ? const Offset(0, 1.2)
        : tucked
            ? const Offset(0, 0.14)
            : Offset.zero;
    return AnimatedSlide(
      duration: duration,
      curve: AppMotion.ease,
      offset: offset,
      child: AnimatedScale(
        duration: duration,
        curve: AppMotion.ease,
        scale: show && tucked ? 0.975 : 1,
        alignment: Alignment.bottomCenter,
        child: AnimatedOpacity(
          duration: reduced ? Duration.zero : AppMotion.fast,
          opacity: show ? (tucked ? 0.94 : 1) : 0,
          child: Padding(
            padding: EdgeInsets.fromLTRB(18, 0, 18, bottom + 10),
            child: _DockSurface(
              selectedIndex: selectedIndex,
              onChanged: onChanged,
              items: items,
            ),
          ),
        ),
      ),
    );
  }
}

class GlassDockItem {
  const GlassDockItem({required this.icon, required this.selectedIcon, required this.label});
  final IconData icon;
  final IconData selectedIcon;
  final String label;
}

class _DockSurface extends StatelessWidget {
  const _DockSurface({required this.selectedIndex, required this.onChanged, required this.items});
  final int selectedIndex;
  final ValueChanged<int> onChanged;
  final List<GlassDockItem> items;

  @override
  Widget build(BuildContext context) {
    final reduced = AppMotion.reduced(context);
    final duration = reduced ? Duration.zero : AppMotion.normal;
    return LiquidGlass(
      height: 74,
      radius: 30,
      tone: LiquidGlassTone.light,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final count = items.length;
          final itemWidth = count == 0 ? 0.0 : constraints.maxWidth / count;
          return Stack(
            fit: StackFit.expand,
            children: [
              if (count > 0)
                AnimatedPositioned(
                  duration: duration,
                  curve: AppMotion.ease,
                  left: selectedIndex.clamp(0, count - 1) * itemWidth + 3,
                  top: 2,
                  bottom: 2,
                  width: (itemWidth - 6).clamp(0.0, double.infinity),
                  child: LiquidGlass(
                    radius: 22,
                    tone: LiquidGlassTone.strong,
                    elevated: false,
                    padding: EdgeInsets.zero,
                    child: const SizedBox.expand(),
                  ),
                ),
              Row(
                children: List.generate(count, (index) {
                  final item = items[index];
                  final selected = index == selectedIndex;
                  return Expanded(
                    child: Semantics(
                      button: true,
                      selected: selected,
                      label: item.label,
                      child: Pressable(
                        onTap: () => onChanged(index),
                        haptic: HapticLevel.selection,
                        scaleDown: 0.96,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 3),
                          child: Center(child: _DockLabel(item: item, selected: selected)),
                        ),
                      ),
                    ),
                  );
                }),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _DockLabel extends StatelessWidget {
  const _DockLabel({required this.item, required this.selected});
  final GlassDockItem item;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final color = selected ? AppColors.textPrimary : AppColors.textMuted;
    return Column(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(
          selected ? item.selectedIcon : item.icon,
          size: 21,
          color: selected ? AppColors.textPrimary : AppColors.textSecondary,
        ),
        const SizedBox(height: 2),
        Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              item.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.caption(10, color: color).copyWith(fontWeight: selected ? FontWeight.w700 : FontWeight.w500),
            ),
          ),
        ),
      ],
    );
  }
}
