import 'dart:io';

import 'package:material_ui/material_ui.dart';

/// A photo to take in a form: a thumbnail once taken, and Take or Retake.
class PhotoRow extends StatelessWidget {
  const PhotoRow({
    super.key,
    required this.label,
    required this.path,
    required this.onTake,
  });

  final String label;
  final String? path;
  final VoidCallback? onTake;

  @override
  Widget build(BuildContext context) {
    final fallback = Icon(
      path == null ? Icons.photo_camera_outlined : Icons.check_circle_outline,
    );
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: SizedBox(
        width: 48,
        height: 48,
        child: path == null
            ? fallback
            : ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: Image.file(
                  File(path!),
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => fallback,
                ),
              ),
      ),
      title: Text(label),
      subtitle: Text(path == null ? 'Not taken' : 'Taken'),
      trailing: TextButton(
        onPressed: onTake,
        child: Text(path == null ? 'Take photo' : 'Retake'),
      ),
    );
  }
}
