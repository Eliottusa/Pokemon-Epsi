// App.tsx

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { indexedDbService } from './services/indexedDbService';
import { pokemonApiService } from './services/pokemonApiService';
import { Pokemon, TokenBalance, AppMessage, PokemonStatus, PokemonRarity } from './types';
import Button from './components/Button';
import Modal from './components/Modal';
import { Coins, Sparkles, RefreshCw, XCircle, Gem, Loader2, ExternalLink, BookOpen } from 'lucide-react';

const GENERATION_COST = 10;
const OWNED_POKEMON_SCORE = 10;
const RESOLD_POKEMON_SCORE = 3;

/**
 * Calculates the resell value of a Pokémon based on its rarity.
 * @param rarity The rarity of the Pokémon.
 * @returns The number of tokens the user gets back upon reselling.
 */
const getResellValue = (rarity: PokemonRarity): number => {
  switch (rarity) {
    case PokemonRarity.F: return 1;
    case PokemonRarity.E: return 2;
    case PokemonRarity.D: return 3;
    case PokemonRarity.C: return 5;
    case PokemonRarity.B: return 8;
    case PokemonRarity.A: return 13;
    case PokemonRarity.S: return 21;
    case PokemonRarity.S_PLUS: return 34;
    default: return 1; // Fallback for any unknown rarity
  }
};

const rarityOrder: { [key in PokemonRarity]: number } = {
  [PokemonRarity.F]: 0,
  [PokemonRarity.E]: 1,
  [PokemonRarity.D]: 2,
  [PokemonRarity.C]: 3,
  [PokemonRarity.B]: 4,
  [PokemonRarity.A]: 5,
  [PokemonRarity.S]: 6,
  [PokemonRarity.S_PLUS]: 7,
};

const App: React.FC = () => {
  const [pokemons, setPokemons] = useState<Pokemon[]>([]);
  const [tokenBalance, setTokenBalance] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isGeneratingPokemon, setIsGeneratingPokemon] = useState<boolean>(false);
  const [message, setMessage] = useState<AppMessage | null>(null);
  const [sortOrder, setSortOrder] = useState<'date' | 'rarity-desc' | 'rarity-asc'>('date');


  // Modal states
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalTitle, setModalTitle] = useState<string>('');
  const [modalContent, setModalContent] = useState<React.ReactNode>(null);
  const [modalOnConfirm, setModalOnConfirm] = useState<(() => void) | undefined>(undefined);
  const [isModalConfirmLoading, setIsModalConfirmLoading] = useState<boolean>(false);
  const [pokemonToResellId, setPokemonToResellId] = useState<string | null>(null);

  const fetchAppData = useCallback(async () => {
    setIsLoading(true);
    try {
      const fetchedPokemons = await indexedDbService.getPokemons();
      setPokemons(fetchedPokemons);
      
      const balance = await indexedDbService.getTokenBalance();
      setTokenBalance(balance.amount);
      setMessage(null);
    } catch (error) {
      console.error("Failed to fetch app data:", error);
      showMessage('error', 'Failed to load app data. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAppData();
  }, [fetchAppData]);

  const showMessage = useCallback((type: 'success' | 'error' | 'warning', text: string) => {
    setMessage({ type, text });
    const timer = setTimeout(() => {
      setMessage(null);
    }, 5000); // Message disappears after 5 seconds
    return () => clearTimeout(timer);
  }, []);

  const handleGeneratePokemon = async () => {
    if (tokenBalance < GENERATION_COST) {
      showMessage('warning', `You need ${GENERATION_COST} tokens to generate a Pokémon. Current balance: ${tokenBalance}.`);
      return;
    }

    setIsGeneratingPokemon(true);
    let originalTokenBalance = tokenBalance; // Store original balance for rollback
    
    try {
      // Deduct tokens immediately
      const newBalanceAfterDeduction = originalTokenBalance - GENERATION_COST;
      setTokenBalance(newBalanceAfterDeduction);
      await indexedDbService.updateTokenBalance(newBalanceAfterDeduction);
      
      const newPokemon = await pokemonApiService.generatePokemon();
      await indexedDbService.addPokemon(newPokemon);
      setPokemons((prevPokemons) => [newPokemon, ...prevPokemons]);
      showMessage('success', `Awesome! You generated a new Pokémon: ${newPokemon.name} (${newPokemon.rarity})!`);
      
    } catch (error) {
      console.error("Error generating Pokémon:", error);
      // Rollback token deduction on failure
      const revertedBalance = originalTokenBalance;
      setTokenBalance(revertedBalance);
      await indexedDbService.updateTokenBalance(revertedBalance);
      
      const errorMessage = error instanceof Error ? error.message : String(error);

      if (errorMessage.includes('Could not connect to the Pokémon API')) {
        setModalTitle("API Connection Error");
        setModalContent(
          <div>
            <p className="text-gray-700 mb-4">
              The application could not connect to the Pokémon generation service. This is often due to a security certificate (HTTPS) issue in your browser.
            </p>
            <p className="text-gray-700 mb-6">
              To resolve this, please follow these steps:
            </p>
            <ol className="list-decimal list-inside space-y-2 mb-6 text-gray-700 bg-gray-50 p-4 rounded-md border border-gray-200">
              <li>Click the link below to open it in a new tab.</li>
              <li>Your browser will likely show a security warning.</li>
              <li>Click "Advanced" and choose to "Proceed to the site".</li>
              <li>Once the page loads, return to this app.</li>
              <li>You can now close this window and try generating again.</li>
            </ol>
            <a
              href="https://epsi.journeesdecouverte.fr:22222/v1/generate"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center w-full px-4 py-3 text-base font-medium text-white bg-indigo-600 border border-transparent rounded-lg shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
            >
              Open API Link in New Tab
              <ExternalLink className="ml-2 h-5 w-5" />
            </a>
          </div>
        );
        setModalOnConfirm(undefined); // This will trigger the single "Close" button in the modal
        setIsModalOpen(true);
      } else {
        showMessage('error', `Failed to generate Pokémon: ${errorMessage}. Tokens refunded.`);
      }
    } finally {
      setIsGeneratingPokemon(false);
    }
  };

  const handleResellConfirmation = (pokemon: Pokemon) => {
    const resellValue = getResellValue(pokemon.rarity);
    setPokemonToResellId(pokemon.id);
    setModalTitle('Resell Pokémon');
    setModalContent(
      <p className="text-gray-700">
        Are you sure you want to resell <span className="font-semibold text-indigo-700">{pokemon.name}</span>?
        You will receive <span className="font-bold text-green-600">{resellValue} tokens</span> back. This action cannot be undone.
      </p>
    );
    setModalOnConfirm(() => async () => {
      setIsModalConfirmLoading(true);
      try {
        const pokemonToResell = pokemons.find(p => p.id === pokemon.id);
        if (pokemonToResell) {
          const updatedPokemon = { ...pokemonToResell, status: PokemonStatus.RESOLD };
          await indexedDbService.updatePokemon(updatedPokemon);
          
          const newBalance = tokenBalance + resellValue;
          await indexedDbService.updateTokenBalance(newBalance);

          // Update state after DB operations are successful
          setPokemons((prevPokemons) =>
            prevPokemons.map((p) => (p.id === updatedPokemon.id ? updatedPokemon : p)),
          );
          setTokenBalance(newBalance);
          
          showMessage('success', `${pokemonToResell.name} resold successfully! You gained ${resellValue} tokens.`);
        }
      } catch (error) {
        console.error("Error reselling Pokémon:", error);
        showMessage('error', `Failed to resell Pokémon: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        setIsModalConfirmLoading(false);
        closeModal();
      }
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setPokemonToResellId(null);
    setModalTitle('');
    setModalContent(null);
    setModalOnConfirm(undefined);
    setIsModalConfirmLoading(false);
  };

  // Memoized rarity colors for consistent styling
  const getRarityColor = useCallback((rarity: PokemonRarity) => {
    switch (rarity) {
      case PokemonRarity.F: return 'bg-gray-200 text-gray-800';
      case PokemonRarity.E: return 'bg-gray-300 text-gray-900';
      case PokemonRarity.D: return 'bg-blue-100 text-blue-800';
      case PokemonRarity.C: return 'bg-green-100 text-green-800';
      case PokemonRarity.B: return 'bg-purple-100 text-purple-800';
      case PokemonRarity.A: return 'bg-yellow-100 text-yellow-800';
      case PokemonRarity.S: return 'bg-orange-100 text-orange-800';
      case PokemonRarity.S_PLUS: return 'bg-red-100 text-red-800 font-bold';
      default: return 'bg-gray-100 text-gray-700';
    }
  }, []);

  const pokedexScore = useMemo(() => {
    if (!pokemons) return 0;
    return pokemons.reduce((score, pokemon) => {
      return score + (pokemon.status === PokemonStatus.OWNED ? OWNED_POKEMON_SCORE : RESOLD_POKEMON_SCORE);
    }, 0);
  }, [pokemons]);

  const sortedPokemons = useMemo(() => {
    return [...pokemons].sort((a, b) => {
      switch (sortOrder) {
        case 'rarity-desc':
          return rarityOrder[b.rarity] - rarityOrder[a.rarity];
        case 'rarity-asc':
          return rarityOrder[a.rarity] - rarityOrder[b.rarity];
        case 'date':
        default:
          return new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime();
      }
    });
  }, [pokemons, sortOrder]);

  return (
    <div className="container mx-auto p-4 sm:p-6 lg:p-8">
      <h1 className="text-4xl sm:text-5xl font-extrabold text-center mb-10 text-indigo-800 drop-shadow-md">
        Pokémon Generator Lab
      </h1>

      {message && (
        <div
          className={`p-4 mb-6 rounded-lg shadow-md flex items-center justify-between transition-opacity duration-300 ${
            message.type === 'success' ? 'bg-green-100 text-green-800' :
            message.type === 'error' ? 'bg-red-100 text-red-800' :
            'bg-yellow-100 text-yellow-800'
          }`}
          role="alert"
        >
          <p className="font-medium">{message.text}</p>
          <Button variant="ghost" size="sm" onClick={() => setMessage(null)}>
            <XCircle className="h-5 w-5" />
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
        {/* Token Balance */}
        <div className="bg-yellow-50 p-4 sm:p-6 rounded-xl shadow-md flex items-center justify-between">
          <h2 className="text-xl sm:text-2xl font-bold text-yellow-800 flex items-center gap-3">
            <Gem className="h-7 w-7 text-yellow-600" />
            Your Tokens:
          </h2>
          <span className="text-3xl sm:text-4xl font-extrabold text-yellow-900 leading-none">
            {tokenBalance}
          </span>
        </div>
        {/* Pokedex Score */}
        <div className="bg-blue-50 p-4 sm:p-6 rounded-xl shadow-md flex items-center justify-between">
          <h2 className="text-xl sm:text-2xl font-bold text-blue-800 flex items-center gap-3">
            <BookOpen className="h-7 w-7 text-blue-600" />
            Pokedex Score:
          </h2>
          <span className="text-3xl sm:text-4xl font-extrabold text-blue-900 leading-none">
            {pokedexScore}
          </span>
        </div>
      </div>

      {/* Generate Pokémon Section */}
      <div className="bg-white p-6 sm:p-8 rounded-xl shadow-lg mb-10 text-center">
        <h2 className="text-2xl sm:text-3xl font-bold mb-4 text-gray-900">
          Generate New Pokémon
        </h2>
        <p className="text-gray-600 mb-6">
          Unleash the power of AI to create a unique Pokémon!
          (Cost: <span className="font-semibold text-red-600">{GENERATION_COST} Tokens</span>)
        </p>
        <Button
          onClick={handleGeneratePokemon}
          variant="primary"
          size="lg"
          className="w-full sm:w-auto flex items-center justify-center gap-2"
          disabled={isGeneratingPokemon || isLoading || tokenBalance < GENERATION_COST}
        >
          {isGeneratingPokemon ? (
            <span className="flex items-center">
              <Loader2 className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" />
              Generating...
            </span>
          ) : (
            <>
              <Sparkles className="h-5 w-5" />
              Generate Pokémon
            </>
          )}
        </Button>
      </div>

      {/* Pokémon Collection */}
      <div className="flex flex-col items-center">
        <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-gray-900 text-center">Your Collection</h2>
        <div className="flex justify-center items-center gap-2 mb-6 flex-wrap">
            <span className="text-gray-600 font-medium mr-2">Sort by:</span>
            <Button variant={sortOrder === 'date' ? 'primary' : 'secondary'} size="sm" onClick={() => setSortOrder('date')}>Newest</Button>
            <Button variant={sortOrder === 'rarity-desc' ? 'primary' : 'secondary'} size="sm" onClick={() => setSortOrder('rarity-desc')}>Rarity (High-Low)</Button>
            <Button variant={sortOrder === 'rarity-asc' ? 'primary' : 'secondary'} size="sm" onClick={() => setSortOrder('rarity-asc')}>Rarity (Low-High)</Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center items-center py-12">
          <Loader2 className="animate-spin h-10 w-10 text-indigo-600" />
          <p className="ml-4 text-lg text-gray-600">Loading your Pokémon...</p>
        </div>
      ) : pokemons.length === 0 ? (
        <p className="text-center text-gray-500 text-xl py-12 bg-white rounded-xl shadow-md">
          You haven't generated any Pokémon yet. Start creating above!
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedPokemons.map((pokemon) => {
            const resellValue = getResellValue(pokemon.rarity);
            return (
              <div key={pokemon.id} className="bg-white p-6 rounded-xl shadow-md border border-gray-100 hover:shadow-lg transition-shadow duration-200 flex flex-col">
                <div className="flex-grow">
                  <div className="relative w-full h-48 mb-4 rounded-lg overflow-hidden bg-gray-100 flex items-center justify-center">
                    <img
                      src={`data:image/png;base64,${pokemon.imageBase64}`}
                      alt={pokemon.name}
                      className="object-contain w-full h-full"
                      loading="lazy"
                    />
                    {pokemon.status === PokemonStatus.RESOLD && (
                      <div className="absolute inset-0 bg-gray-800 bg-opacity-75 flex items-center justify-center text-white text-lg font-bold">
                        RESOLD
                      </div>
                    )}
                  </div>
                  <h3 className="text-xl font-semibold mb-2 text-gray-900 flex items-center justify-between">
                    <span>{pokemon.name}</span>
                    <span className={`text-xs px-2 py-1 rounded-full ${getRarityColor(pokemon.rarity)}`}>
                      {pokemon.rarity}
                    </span>
                  </h3>
                </div>
                <div className="mt-4 pt-4 border-t border-gray-100 flex justify-between items-center text-sm text-gray-500">
                  <span>Generated: {new Date(pokemon.generatedAt).toLocaleDateString()}</span>
                  {pokemon.status === PokemonStatus.OWNED ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleResellConfirmation(pokemon)}
                      aria-label={`Resell ${pokemon.name} for ${resellValue} tokens`}
                    >
                      <Coins className="h-4 w-4 mr-1" /> Resell (+{resellValue})
                    </Button>
                  ) : (
                    <span className="text-red-500 flex items-center gap-1">
                      <RefreshCw className="h-4 w-4" /> Resold
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        title={modalTitle}
        onConfirm={modalOnConfirm}
        confirmButtonText="Resell"
        cancelButtonText="Cancel"
        confirmButtonVariant="primary"
        isLoading={isModalConfirmLoading}
      >
        {modalContent}
      </Modal>
    </div>
  );
};

export default App;