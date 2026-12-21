import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Alert, Modal
} from 'react-native';
import { Colors } from './src/theme/colors';
import { Product, DietaryRules, ScanHistoryItem, SnackBudget, LoggedSnack } from './src/types';
import { INDIAN_PRODUCTS_CATALOG } from './src/data/catalog';
import { HomeScreen } from './src/screens/HomeScreen';
import { ScannerScreen } from './src/screens/ScannerScreen';
import { ProductDossierModal } from './src/screens/ProductDossierModal';
import { DecoderScreen } from './src/screens/DecoderScreen';
import { SnackBudgetScreen } from './src/screens/SnackBudgetScreen';
import { CalculatorsScreen } from './src/screens/CalculatorsScreen';
import { CompareScreen } from './src/screens/CompareScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { evaluateDietaryCompliance } from './src/services/dietaryRadar';
import { AppStorage } from './src/services/storage';

export function Tools({close}:{close:()=>void}) {
  const [activeTab, setActiveTab] = useState<'home' | 'decoder' | 'budget' | 'profile'>('home');
  const [scannerVisible, setScannerVisible] = useState(false);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [activeToolModal, setActiveToolModal] = useState<string | null>(null);

  // Persistent States
  const [dietaryRules, setDietaryRules] = useState<DietaryRules>({
    vegetarian: false,
    diabetic: false,
    lowSodium: false,
    glutenFree: false,
    lactoseFree: false
  });
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [snackBudget, setSnackBudget] = useState<SnackBudget>({
    targetCalories: 350,
    targetSodium: 500,
    targetSugars: 15,
    loggedSnacks: []
  });

  // Load saved state on mount
  useEffect(() => {
    (async () => {
      const rules = await AppStorage.getDietaryRules();
      setDietaryRules(rules);

      const history = await AppStorage.getScanHistory();
      setScanHistory(history);

      const favs = await AppStorage.getFavorites();
      setFavorites(favs);

      const budget = await AppStorage.getSnackBudget();
      setSnackBudget(budget);
    })();
  }, []);

  const handleBarcodeScanned = (rawBarcode: string) => {
    const clean = rawBarcode.trim();
    setScannerVisible(false);

    // Look up in Indian catalog
    const match = INDIAN_PRODUCTS_CATALOG.find(
      p => p.barcode === clean
    );

    if (!match) {Alert.alert('No match','Check the package or enter the label in your diary.');return}
    const productToDisplay = match;
    setActiveProduct(productToDisplay);

    // Save to history
    const historyItem: ScanHistoryItem = {
      barcode: productToDisplay.barcode,
      name: productToDisplay.name,
      brand: productToDisplay.brand,
      image: productToDisplay.image,
      novaGroup: productToDisplay.novaGroup,
      novaBg: productToDisplay.novaBg,
      novaColor: productToDisplay.novaColor,
      healthScore: productToDisplay.healthScore,
      calories: productToDisplay.calories,
      sugars: productToDisplay.sugars,
      sodium: productToDisplay.sodium,
      timestamp: new Date().toISOString()
    };
    AppStorage.saveScan(historyItem).then(setScanHistory);
  };

  const handleToggleFavorite = async (barcode: string) => {
    const updated = await AppStorage.toggleFavorite(barcode);
    setFavorites(updated);
  };

  const handleLogToBudget = async (product: Product) => {
    const newSnack: LoggedSnack = {
      id: Date.now().toString(),
      barcode: product.barcode,
      name: product.name,
      brand: product.brand,
      calories: product.calories,
      sodium: product.sodium,
      sugars: product.sugars,
      timestamp: new Date().toISOString()
    };
    const updatedBudget = {
      ...snackBudget,
      loggedSnacks: [newSnack, ...snackBudget.loggedSnacks]
    };
    setSnackBudget(updatedBudget);
    await AppStorage.saveSnackBudget(updatedBudget);
    setActiveProduct(null);
    setActiveTab('budget');
  };

  const handleClearBudget = async () => {
    const cleared = { ...snackBudget, loggedSnacks: [] };
    setSnackBudget(cleared);
    await AppStorage.saveSnackBudget(cleared);
  };

  const activeGuardrailCount = Object.values(dietaryRules).filter(Boolean).length;
  const compliance = activeProduct ? evaluateDietaryCompliance(activeProduct, dietaryRules) : {
    status: 'PASS' as const,
    activeRuleCount: 0,
    violations: [],
    warnings: [],
    passes: []
  };

  return (
    <SafeAreaView style={styles.rootContainer}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <TouchableOpacity onPress={close} style={{padding:16}}><Text style={{fontWeight:'700',color:'#18533f'}}>‹  Food diary   ·   Tools use shared device storage</Text></TouchableOpacity>
      <View style={styles.screenContainer}>
        {activeTab === 'home' && (
          <HomeScreen
            onOpenScanner={() => setScannerVisible(true)}
            onSelectProduct={setActiveProduct}
            onDecodeBarcode={handleBarcodeScanned}
            onOpenTool={tool => {
              if (tool === 'decoder') setActiveTab('decoder');
              else if (tool === 'budget') setActiveTab('budget');
              else if (tool === 'profile') setActiveTab('profile');
              else setActiveToolModal(tool);
            }}
            activeGuardrailCount={activeGuardrailCount}
          />
        )}

        {activeTab === 'decoder' && (
          <DecoderScreen onClose={() => setActiveTab('home')} />
        )}

        {activeTab === 'budget' && (
          <SnackBudgetScreen
            budget={snackBudget}
            onClearBudget={handleClearBudget}
            onClose={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileScreen
            dietaryRules={dietaryRules}
            onUpdateDietaryRules={rules => {
              setDietaryRules(rules);
              AppStorage.saveDietaryRules(rules);
            }}
            scanHistory={scanHistory}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectProductBarcode={handleBarcodeScanned}
            onClearHistory={async () => {
              await AppStorage.clearHistory();
              setScanHistory([]);
            }}
            onClose={() => setActiveTab('home')}
          />
        )}
      </View>

      {/* Blinkit Bottom Navigation Bar */}
      <View style={styles.bottomNav}>
        {/* Home Tab */}
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => setActiveTab('home')}
        >
          <Text style={styles.navEmoji}>{activeTab === 'home' ? '🏠' : '🛖'}</Text>
          <Text style={[styles.navText, activeTab === 'home' && styles.navTextActive]}>
            Home
          </Text>
        </TouchableOpacity>

        {/* Decoder Tab */}
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => setActiveTab('decoder')}
        >
          <Text style={styles.navEmoji}>🧪</Text>
          <Text style={[styles.navText, activeTab === 'decoder' && styles.navTextActive]}>
            Decoder
          </Text>
        </TouchableOpacity>

        {/* Center Floating Action Button: SCAN */}
        <View style={styles.scanButtonWrapper}>
          <TouchableOpacity
            style={styles.scanFab}
            onPress={() => setScannerVisible(true)}
            activeOpacity={0.85}
          >
            <Text style={styles.scanFabIcon}>📷</Text>
            <Text style={styles.scanFabText}>SCAN</Text>
          </TouchableOpacity>
        </View>

        {/* Budget Tab */}
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => setActiveTab('budget')}
        >
          <Text style={styles.navEmoji}>🎯</Text>
          <Text style={[styles.navText, activeTab === 'budget' && styles.navTextActive]}>
            Budget
          </Text>
        </TouchableOpacity>

        {/* Profile Tab */}
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => setActiveTab('profile')}
        >
          <Text style={styles.navEmoji}>👤</Text>
          <Text style={[styles.navText, activeTab === 'profile' && styles.navTextActive]}>
            Profile
          </Text>
        </TouchableOpacity>
      </View>

      {/* Fullscreen Scanner Modal */}
      <Modal visible={scannerVisible} animationType="slide" onRequestClose={() => setScannerVisible(false)}>
        <ScannerScreen
          onClose={() => setScannerVisible(false)}
          onBarcodeScanned={handleBarcodeScanned}
        />
      </Modal>

      {/* Product Dossier Slide-Up Modal */}
      <ProductDossierModal
        visible={activeProduct !== null}
        product={activeProduct}
        dietaryCompliance={compliance}
        isFavorite={activeProduct ? favorites.includes(activeProduct.barcode) : false}
        onToggleFavorite={() => activeProduct && handleToggleFavorite(activeProduct.barcode)}
        onClose={() => setActiveProduct(null)}
        onLogToBudget={handleLogToBudget}
        onCompareCleanSwap={p => {
          setActiveProduct(null);
          setActiveToolModal('compare');
        }}
        onInspectSwap={barcode => handleBarcodeScanned(barcode)}
      />

      {/* Tool Modal: Calculators */}
      <Modal
        visible={activeToolModal === 'calculators'}
        animationType="slide"
        onRequestClose={() => setActiveToolModal(null)}
      >
        <CalculatorsScreen onClose={() => setActiveToolModal(null)} />
      </Modal>

      {/* Tool Modal: Compare Arena */}
      <Modal
        visible={activeToolModal === 'compare'}
        animationType="slide"
        onRequestClose={() => setActiveToolModal(null)}
      >
        <CompareScreen
          initialProductA={activeProduct}
          onClose={() => setActiveToolModal(null)}
          onInspectProduct={p => {
            setActiveToolModal(null);
            setActiveProduct(p);
          }}
        />
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF'
  },
  screenContainer: {
    flex: 1
  },
  bottomNav: {
    height: 64,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4
  },
  navEmoji: {
    fontSize: 18,
    marginBottom: 2
  },
  navText: {
    fontSize: 9,
    fontWeight: '600',
    color: Colors.textMuted
  },
  navTextActive: {
    color: Colors.primaryDark,
    fontWeight: '800'
  },
  scanButtonWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -24
  },
  scanFab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: Colors.primaryDark,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#FFFFFF',
    shadowColor: Colors.primaryDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8
  },
  scanFabIcon: {
    fontSize: 18
  },
  scanFabText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
    marginTop: 1
  }
});
