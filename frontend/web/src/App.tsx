import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface AirdropData {
  id: string;
  name: string;
  chain: string;
  retentionScore: number;
  userGroup: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [airdrops, setAirdrops] = useState<AirdropData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingData, setCreatingData] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newData, setNewData] = useState({ name: "", chain: "Ethereum", value: "" });
  const [selectedAirdrop, setSelectedAirdrop] = useState<AirdropData | null>(null);
  const [filterChain, setFilterChain] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [stats, setStats] = useState({ total: 0, verified: 0, avgScore: 0, recent: 0 });
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected || isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setAirdrops([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const airdropsList: AirdropData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          airdropsList.push({
            id: businessId,
            name: businessData.name,
            chain: "Ethereum",
            retentionScore: Number(businessData.publicValue1) || 0,
            userGroup: "Anonymous",
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setAirdrops(airdropsList);
      updateStats(airdropsList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setAirdrops([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (list: AirdropData[]) => {
    const total = list.length;
    const verified = list.filter(m => m.isVerified).length;
    const avgScore = list.length > 0 
      ? list.reduce((sum, m) => sum + m.publicValue1, 0) / list.length 
      : 0;
    const recent = list.filter(m => Date.now()/1000 - m.timestamp < 60 * 60 * 24 * 7).length;
    setStats({ total, verified, avgScore, recent });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to proceed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createData = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingData(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating encrypted data..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const numericValue = parseInt(newData.value) || 0;
      const businessId = `airdrop-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, numericValue);
      const tx = await contract.createBusinessData(
        businessId,
        newData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        "Ghost Airdrop Pulse Data"
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Data created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewData({ name: "", chain: "Ethereum", value: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingData(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const result = await contract.isAvailable();
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: "Contract is available" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredAirdrops = airdrops.filter(item => {
    const matchesChain = filterChain === "All" || item.chain === filterChain;
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         item.id.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesChain && matchesSearch;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing Ghost Pulse...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Ghost Airdrop Pulse</h1>
          <p>FHE-Powered Retention Analytics</p>
        </div>
        <div className="header-actions">
          <button onClick={handleCheckAvailable} className="check-btn">Check Contract</button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Data
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="dashboard-container">
        <div className="dashboard-panel stats-panel">
          <h3>Total Airdrops</h3>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-trend">+{stats.recent} this week</div>
        </div>
        <div className="dashboard-panel stats-panel">
          <h3>Verified Data</h3>
          <div className="stat-value">{stats.verified}/{stats.total}</div>
          <div className="stat-trend">FHE Verified</div>
        </div>
        <div className="dashboard-panel stats-panel">
          <h3>Avg Retention</h3>
          <div className="stat-value">{stats.avgScore.toFixed(1)}%</div>
          <div className="stat-trend">Encrypted</div>
        </div>
        <div className="dashboard-panel stats-panel">
          <h3>Active Chains</h3>
          <div className="stat-value">3</div>
          <div className="stat-trend">Cross-Chain</div>
        </div>
      </div>

      <div className="main-content">
        <div className="control-section">
          <div className="search-box">
            <input 
              type="text" 
              placeholder="Search airdrops..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="filter-section">
            <select value={filterChain} onChange={(e) => setFilterChain(e.target.value)}>
              <option value="All">All Chains</option>
              <option value="Ethereum">Ethereum</option>
              <option value="Polygon">Polygon</option>
              <option value="Arbitrum">Arbitrum</option>
            </select>
            <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="data-list">
          <div className="list-header">
            <div className="header-cell">Name</div>
            <div className="header-cell">Chain</div>
            <div className="header-cell">Retention</div>
            <div className="header-cell">Status</div>
            <div className="header-cell">Actions</div>
          </div>
          <div className="list-body">
            {filteredAirdrops.length === 0 ? (
              <div className="empty-state">
                <p>No airdrop data found</p>
                <button 
                  className="create-btn"
                  onClick={handleCreateClick}
                >
                  Create First Entry
                </button>
              </div>
            ) : filteredAirdrops.map((item) => (
              <div className="list-item" key={item.id}>
                <div className="cell">{item.name}</div>
                <div className="cell">{item.chain}</div>
                <div className="cell">{item.publicValue1}%</div>
                <div className="cell">
                  <span className={`status-badge ${item.isVerified ? 'verified' : 'pending'}`}>
                    {item.isVerified ? 'Verified' : 'Pending'}
                  </span>
                </div>
                <div className="cell">
                  <button 
                    className="action-btn"
                    onClick={() => handleDecryptClick(item.id)}
                    disabled={!isConnected || fheIsDecrypting}
                  >
                    {item.isVerified ? 'View' : 'Decrypt'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="chart-section">
          <h3>Retention Analytics</h3>
          <div className="chart-placeholder">
            <div className="chart-bar" style={{ height: '80%' }}></div>
            <div className="chart-bar" style={{ height: '60%' }}></div>
            <div className="chart-bar" style={{ height: '90%' }}></div>
            <div className="chart-bar" style={{ height: '40%' }}></div>
            <div className="chart-bar" style={{ height: '70%' }}></div>
          </div>
        </div>

        <div className="realtime-panel">
          <h3>Real-time Metrics</h3>
          <div className="metrics-grid">
            <div className="metric">
              <div className="metric-label">Active Users</div>
              <div className="metric-value">1,234</div>
            </div>
            <div className="metric">
              <div className="metric-label">Cross-Chain</div>
              <div className="metric-value">89%</div>
            </div>
            <div className="metric">
              <div className="metric-label">FHE Operations</div>
              <div className="metric-value">456</div>
            </div>
            <div className="metric">
              <div className="metric-label">Avg ROI</div>
              <div className="metric-value">3.2x</div>
            </div>
          </div>
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2>New Encrypted Data</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-btn">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Data Name</label>
                <input 
                  type="text" 
                  value={newData.name}
                  onChange={(e) => setNewData({...newData, name: e.target.value})}
                  placeholder="Enter data name"
                />
              </div>
              <div className="form-group">
                <label>Chain</label>
                <select 
                  value={newData.chain}
                  onChange={(e) => setNewData({...newData, chain: e.target.value})}
                >
                  <option value="Ethereum">Ethereum</option>
                  <option value="Polygon">Polygon</option>
                  <option value="Arbitrum">Arbitrum</option>
                </select>
              </div>
              <div className="form-group">
                <label>Value (Integer only)</label>
                <input 
                  type="number" 
                  value={newData.value}
                  onChange={(e) => setNewData({...newData, value: e.target.value})}
                  placeholder="Enter integer value"
                />
                <div className="hint">FHE Encrypted Integer</div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createData} 
                disabled={creatingData || isEncrypting || !newData.name || !newData.value}
                className="submit-btn"
              >
                {creatingData || isEncrypting ? "Encrypting..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;