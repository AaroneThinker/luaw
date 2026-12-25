import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

/// Hands a file to the phone's share sheet, so the person can save it,
/// open it, or send it on (a statement PDF to WhatsApp or Drive, say).
abstract class FileSharer {
  Future<void> share(Uint8List bytes, String fileName, {String? subject});
}

class DeviceFileSharer implements FileSharer {
  @override
  Future<void> share(
    Uint8List bytes,
    String fileName, {
    String? subject,
  }) async {
    final dir = await getTemporaryDirectory();
    final file = File('${dir.path}/$fileName');
    await file.writeAsBytes(bytes, flush: true);
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile(file.path, mimeType: 'application/pdf')],
        subject: subject,
      ),
    );
  }
}

final fileSharerProvider = Provider<FileSharer>((ref) => DeviceFileSharer());
