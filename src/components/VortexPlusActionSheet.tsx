import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';

interface Props {
  visible: boolean;
  offlineMode: boolean;
  onToggleOffline: () => void;
  onClose: () => void;
  onAttachmentPicked: (item: { name: string; uri: string; type: string }) => void;
}

export const VortexPlusActionSheet: React.FC<Props> = ({
  visible,
  offlineMode,
  onToggleOffline,
  onClose,
  onAttachmentPicked,
}) => {
  const pickCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (!res.canceled && res.assets?.[0]) {
      onAttachmentPicked({ name: 'CameraCapture.jpg', uri: res.assets[0].uri, type: 'image' });
      onClose();
    }
  };

  const pickGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.85 });
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      onAttachmentPicked({ name: asset.fileName || 'GalleryImage.jpg', uri: asset.uri, type: 'image' });
      onClose();
    }
  };

  const pickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (!res.canceled && res.assets?.[0]) {
      const doc = res.assets[0];
      onAttachmentPicked({ name: doc.name, uri: doc.uri, type: 'document' });
      onClose();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <View style={styles.sheet}>
          <Text style={styles.heading}>MULTIMODAL & ENGINE CONTROLS</Text>
          <View style={styles.row}>
            <TouchableOpacity style={styles.tile} onPress={pickCamera}>
              <Ionicons name="camera-outline" size={22} color="#38BDF8" />
              <Text style={styles.tileText}>Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tile} onPress={pickGallery}>
              <Ionicons name="images-outline" size={22} color="#38BDF8" />
              <Text style={styles.tileText}>Gallery</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tile} onPress={pickDocument}>
              <Ionicons name="document-text-outline" size={22} color="#38BDF8" />
              <Text style={styles.tileText}>Files / Code</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.toggleBtn} onPress={onToggleOffline}>
            <Ionicons name={offlineMode ? 'airplane' : 'cloud-done-outline'} size={20} color="#38BDF8" />
            <Text style={styles.toggleText}>
              {offlineMode ? 'Offline Local Qwen GGUF Forced (Tap for Auto)' : 'Hybrid Cloud + Local GGUF Active'}
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.75)' },
  sheet: {
    backgroundColor: '#0B0F19',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    borderTopWidth: 1,
    borderColor: 'rgba(56,189,248,0.25)',
  },
  heading: { color: '#64748B', fontSize: 11, fontWeight: '700', letterSpacing: 1.2, marginBottom: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    marginHorizontal: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tileText: { color: '#E2E8F0', fontSize: 12, marginTop: 6, fontWeight: '600' },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  toggleText: { color: '#E2E8F0', fontSize: 13, marginLeft: 10, fontWeight: '600' },
});
