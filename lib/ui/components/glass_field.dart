import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import 'liquid_glass.dart';

class GlassTextField extends StatelessWidget {
  const GlassTextField({
    super.key,
    this.label = '',
    this.hint,
    this.controller,
    this.onChanged,
    this.onSubmitted,
    this.validator,
    this.obscureText = false,
    this.isSearchField = false,
    this.suffixIcon,
    this.prefixIcon,
    this.focusNode,
    this.autofocus = false,
    this.keyboardType,
    this.textInputAction,
    this.maxLines = 1,
  });

  final String label;
  final String? hint;
  final TextEditingController? controller;
  final ValueChanged<String>? onChanged;
  final void Function(String)? onSubmitted;
  final String? Function(String?)? validator;
  final bool obscureText;
  final bool isSearchField;
  final Widget? suffixIcon;
  final Widget? prefixIcon;
  final FocusNode? focusNode;
  final bool autofocus;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final int maxLines;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (label.isNotEmpty) ...[
          Text(label, style: AppText.caption(11, color: AppColors.ink)),
          const SizedBox(height: 6),
        ],
        LiquidGlass(
          radius: 16,
          tone: LiquidGlassTone.strong,
          elevated: false,
          padding: EdgeInsets.zero,
          child: TextFormField(
            autofocus: autofocus,
            focusNode: focusNode,
            controller: controller,
            onChanged: onChanged,
            onFieldSubmitted: onSubmitted,
            validator: validator,
            obscureText: obscureText,
            keyboardType: keyboardType,
            textInputAction: textInputAction,
            maxLines: obscureText ? 1 : maxLines,
            cursorColor: AppColors.ink,
            style: AppText.sans(14, color: AppColors.ink),
            decoration: InputDecoration(
              hintText: hint,
              hintStyle: AppText.sans(14, color: AppColors.faint),
              isDense: true,
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              errorBorder: InputBorder.none,
              focusedErrorBorder: InputBorder.none,
              errorStyle: AppText.caption(10, color: AppColors.danger),
              errorMaxLines: 2,
              prefixIcon: prefixIcon == null
                  ? null
                  : Padding(
                      padding: const EdgeInsets.only(left: 12, right: 4),
                      child: IconTheme(data: const IconThemeData(color: AppColors.muted, size: 18), child: prefixIcon!),
                    ),
              prefixIconConstraints: const BoxConstraints(minWidth: 0, minHeight: 0),
              suffixIcon: suffixIcon == null
                  ? null
                  : Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: IconTheme(data: const IconThemeData(color: AppColors.muted, size: 18), child: suffixIcon!),
                    ),
              suffixIconConstraints: const BoxConstraints(minWidth: 0, minHeight: 0),
            ),
          ),
        ),
      ],
    );
  }
}
