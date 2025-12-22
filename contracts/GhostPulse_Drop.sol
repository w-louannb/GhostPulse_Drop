pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract GhostPulseDrop is ZamaEthereumConfig {
    
    struct AirdropData {
        string name;                    
        euint32 encryptedValue;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedValue; 
        bool isVerified; 
    }
    

    mapping(string => AirdropData) public airdropData;
    
    string[] public airdropIds;
    
    event AirdropDataCreated(string indexed airdropId, address indexed creator);
    event DecryptionVerified(string indexed airdropId, uint32 decryptedValue);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAirdropData(
        string calldata airdropId,
        string calldata name,
        externalEuint32 encryptedValue,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(airdropData[airdropId].name).length == 0, "Airdrop data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedValue, inputProof)), "Invalid encrypted input");
        
        airdropData[airdropId] = AirdropData({
            name: name,
            encryptedValue: FHE.fromExternal(encryptedValue, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedValue: 0,
            isVerified: false
        });
        
        FHE.allowThis(airdropData[airdropId].encryptedValue);
        
        FHE.makePubliclyDecryptable(airdropData[airdropId].encryptedValue);
        
        airdropIds.push(airdropId);
        
        emit AirdropDataCreated(airdropId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata airdropId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(airdropData[airdropId].name).length > 0, "Airdrop data does not exist");
        require(!airdropData[airdropId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(airdropData[airdropId].encryptedValue);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        airdropData[airdropId].decryptedValue = decodedValue;
        airdropData[airdropId].isVerified = true;
        
        emit DecryptionVerified(airdropId, decodedValue);
    }
    
    function getEncryptedValue(string calldata airdropId) external view returns (euint32) {
        require(bytes(airdropData[airdropId].name).length > 0, "Airdrop data does not exist");
        return airdropData[airdropId].encryptedValue;
    }
    
    function getAirdropData(string calldata airdropId) external view returns (
        string memory name,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedValue
    ) {
        require(bytes(airdropData[airdropId].name).length > 0, "Airdrop data does not exist");
        AirdropData storage data = airdropData[airdropId];
        
        return (
            data.name,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedValue
        );
    }
    
    function getAllAirdropIds() external view returns (string[] memory) {
        return airdropIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}