# Aturan R8/ProGuard untuk build release.
#
# R8 sudah mengobfuscate seluruh kode aplikasi dan library. Aturan keep untuk
# Capacitor (plugin, anotasi @CapacitorPlugin/@PluginMethod, Cordova) sudah
# disertakan sebagai consumer rules oleh library-nya, dan metode
# @JavascriptInterface dijaga oleh aturan default Android Gradle Plugin,
# jadi tidak perlu diduplikasi di sini.

# Simpan nama berkas dan nomor baris supaya laporan crash di Play Console bisa
# dibaca. Play Console memakai mapping.txt yang otomatis disertakan di AAB.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
