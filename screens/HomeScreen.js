import React, { useState, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  SafeAreaView, StatusBar, ScrollView,
  Animated, Easing
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { logout } from '../api';
import AsyncStorage from '@react-native-async-storage/async-storage';

/* -------------------- Sidebar -------------------- */
const SidebarMenu = ({ isOpen, sidebarAnimation, onClose, user }) => {
  const navigation = useNavigation();

  const handleLogout = async () => {
    try {
      const result = await logout();
      if (result.error) {
        console.log('Logout API error:', result.message);
      }
      await AsyncStorage.removeItem('authToken');
      navigation.navigate('Login');
    } catch (error) {
      console.error('Logout error:', error);
      await AsyncStorage.removeItem('authToken');
      navigation.navigate('Login');
    }
  };

  const menuItems = [
    { id: 0, title: 'Home', icon: 'home-outline', action: () => { onClose(); navigation.navigate('Home', { user }); } },
    { id: 2, title: 'Auto Detect', icon: 'camera-outline', action: () => { onClose(); navigation.navigate('AutoDetectScreen'); } },
    { id: 6, title: 'Logout', icon: 'log-out-outline', action: handleLogout },
  ];

  const translateX = sidebarAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [-300, 0], // slide from left
  });

  if (!isOpen) return null;

  return (
    <>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose} />
      <Animated.View style={[styles.sidebar, { transform: [{ translateX }] }]}>
        <View style={styles.sidebarHeader}>
          <Ionicons name="person-circle-outline" size={56} color="#2c683f" />
          <View style={{ marginLeft: 12 }}>
            <Text style={[styles.sidebarUserName, { fontSize: 18 }]}>{user?.name || 'User'}</Text>
            <Text style={[styles.sidebarUserRole, { fontSize: 15 }]}>Security</Text>
          </View>
        </View>
        <ScrollView style={styles.menuItems}>
          {menuItems.map((item) => (
            <TouchableOpacity key={item.id} style={styles.menuItem} onPress={item.action}>
              <Ionicons name={item.icon} size={22} color="#2c683f" />
              <Text style={[styles.menuItemText, { fontSize: 17 }]}>{item.title}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      
      </Animated.View>
    </>
  );
};

/* -------------------- HomeScreen -------------------- */
const HomeScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const user = route.params?.user;

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const sidebarAnimation = useRef(new Animated.Value(0)).current;

  const toggleSidebar = () => {
    if (isSidebarOpen) {
      Animated.timing(sidebarAnimation, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start(() => setIsSidebarOpen(false));
    } else {
      setIsSidebarOpen(true);
      Animated.timing(sidebarAnimation, {
        toValue: 1,
        duration: 300,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start();
    }
  };

  const features = [
    { id: 2, title: 'Auto Detect', icon: 'camera', color: '#5A8F69', bgColor: '#F1F8E9', action: () => navigation.navigate('AutoDetectScreen') },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#7ABA78" />

      {/* Sidebar */}
      <SidebarMenu isOpen={isSidebarOpen} sidebarAnimation={sidebarAnimation} onClose={toggleSidebar} user={user} />

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={toggleSidebar} style={styles.menuButton}>
            <Ionicons name="menu" size={28} color="#2c683f" />
          </TouchableOpacity>
          <View>
            <Text style={styles.greeting}>Welcome back</Text>
            <Text style={styles.userName}>{user?.name || 'User'}</Text>
          </View>
          <TouchableOpacity style={styles.profileButton}></TouchableOpacity>
        </View>

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.featuresGrid}>
          {features.map((feature) => (
            <TouchableOpacity key={feature.id} style={[styles.featureCard, { backgroundColor: feature.bgColor }]} onPress={feature.action}>
              <View style={[styles.featureIcon, { backgroundColor: feature.color }]}>
                <Ionicons name={feature.icon} size={24} color="white" />
              </View>
              <Text style={[styles.featureTitle, { color: feature.color }]}>{feature.title}</Text>
            </TouchableOpacity>
          ))}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

/* -------------------- Styles -------------------- */
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FBF8' },
  scrollContainer: { flexGrow: 1, padding: 30, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, paddingTop: 10 },
  menuButton: { padding: 8 },
  greeting: { fontSize: 16, color: '#5A8F69', marginBottom: 4 },
  userName: { fontSize: 24, fontWeight: '700', color: '#2c683f' },
  profileButton: { padding: 4 },
  sectionTitle: { fontSize: 20, fontWeight: '700', color: '#2c683f', marginBottom: 16 },
  featuresGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 24 },
  featureCard: { width: '48%', padding: 16, borderRadius: 16, marginBottom: 16, shadowColor: '#7ABA78', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 6, elevation: 3, borderWidth: 1, borderColor: '#E8F5E9' },
  featureIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  featureTitle: { fontSize: 16, fontWeight: '600' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 100 },
  sidebar: { position: 'absolute', top: 0, left: 0, bottom: 0, width: '80%', maxWidth: 300, backgroundColor: '#fff', zIndex: 101, shadowColor: '#000', shadowOffset: { width: 2, height: 0 }, shadowOpacity: 0.25, shadowRadius: 10, elevation: 10 },
  sidebarHeader: { flexDirection: 'row', alignItems: 'center', padding: 20, paddingTop: 60, backgroundColor: '#F8FBF8', borderBottomWidth: 1, borderBottomColor: '#E8F5E9' },
  sidebarUserName: { fontSize: 18, fontWeight: '700', color: '#2c683f' },
  sidebarUserRole: { fontSize: 14, color: '#5A8F69', marginTop: 4 },
  menuItems: { flex: 1, paddingVertical: 20 },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, paddingHorizontal: 20 },
  menuItemText: { fontSize: 16, color: '#2c683f', marginLeft: 15, fontWeight: '500' },
  sidebarFooter: { padding: 20, borderTopWidth: 1, borderTopColor: '#E8F5E9' },
  footerText: { fontSize: 12, color: '#5A8F69', textAlign: 'center' },
});

export default HomeScreen;