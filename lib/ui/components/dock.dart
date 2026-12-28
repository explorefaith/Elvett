import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_motion.dart';
import '../../core/theme/app_text.dart';
import 'liquid_glass.dart';

class GlassDock extends StatelessWidget {
  const GlassDock({
    super.key,
    required this.selectedIndex,
    required this.onChanged,
    this.visible = true,
    this.items = const [],
  });

  final int selectedIndex;
  final ValueChanged<int> onChanged;
  final bool visible;
  final List<GlassDockItem> items;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final bottom = media.viewPadding.bottom;
    final keyboard = media.viewInsets.bottom;
    final show = visible && keyboard < 60;
    return AnimatedSlide(
      duration: AppMotion.normal,
      curve: AppMotion.ease,
      offset: show ? Offset.zero : const Offset(0, 1.2),
      child: AnimatedOpacity(
        duration: AppMotion.fast,
        opacity: show ? 1 : 0,
        child: Padding(
          padding: EdgeInsets.fromLTRB(18, 0, 18, bottom + 10),
          child: _DockSurface(
            selectedIndex: selectedIndex,
            onChanged: onChanged,
            items: items,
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
    return LiquidGlass(
      height: 74,
      radius: 30,
      tone: LiquidGlassTone.light,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 5),
      child: Row(
        children: List.generate(items.length, (index) {
          final item = items[index];
          final selected = index == selectedIndex;
          final child = _DockLabel(item: item, selected: selected);
          return Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => onChanged(index),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 3),
                child: selected
                    ? LiquidGlass(
                        radius: 22,
                        tone: LiquidGlassTone.strong,
                        elevated: false,
                        padding: EdgeInsets.zero,
                        child: Center(child: child),
                      )
                    : Center(child: child),
              ),
            ),
          );
        }),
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
    final color = selected ? AppColors.ink : AppColors.muted;
    return Column(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(selected ? item.selectedIcon : item.icon, size: 21, color: selected ? AppColors.ink : AppColors.inkSoft),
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
