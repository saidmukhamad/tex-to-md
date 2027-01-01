{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE ScopedTypeVariables #-}
module Main (main, convert) where

import qualified Control.Exception as E
import Data.Aeson (FromJSON(..), eitherDecodeStrict', encode, withObject, (.:), (.:?), (.!=))
import qualified Data.ByteString as B
import qualified Data.ByteString.Lazy as BL
import Data.Default (def)
import Data.Text (Text)
import qualified Data.Text as T
import Data.Text.Encoding (decodeUtf8, encodeUtf8)
import qualified Data.Time as Time
import Foreign (Ptr, free)
import Foreign.C (CChar)
import Text.DocTemplates (compileTemplate)
import Text.Pandoc.Class (PandocPure, getLog, modifyPureState, runPure, stTime)
import Text.Pandoc.Error (renderError)
import Text.Pandoc.Extensions (Extension(..), disableExtension, getDefaultExtensions)
import Text.Pandoc.Logging (encodeLogMessages)
import Text.Pandoc.Options (ReaderOptions(..), WrapOption(..), WriterOptions(..))
import Text.Pandoc.Readers.LaTeX (readLaTeX)
import Text.Pandoc.Shared (tabFilter)
import Text.Pandoc.Writers.CommonMark (writeCommonMark)

-- Only the two stages used by the browser's Pandoc AST transform are linked.
data Request = ReadLatex | WriteMarkdown Bool Bool

instance FromJSON Request where
  parseJSON = withObject "options" $ \o -> do
    from <- o .: "from"
    to <- o .: "to"
    standalone <- o .:? "standalone" .!= False
    case (from :: Text, to :: Text) of
      ("latex", "json") -> pure ReadLatex
      ("json", "gfm+tex_math_dollars") -> pure (WriteMarkdown True standalone)
      ("json", "gfm-tex_math_gfm+tex_math_dollars") -> pure (WriteMarkdown False standalone)
      _ -> fail "Unsupported conversion"

-- The parser gets an empty file tree, even when a document requests includes.
run :: PandocPure BL.ByteString -> IO ()
run action = do
  now <- Time.getCurrentTime
  let result = runPure $ do
        modifyPureState $ \s -> s { stTime = now }
        (,) <$> action <*> getLog
  case result of
    Left err -> B.writeFile "/stderr" (encodeUtf8 (renderError err))
    Right (output, notes) -> do
      BL.writeFile "/stdout" output
      BL.writeFile "/warnings" (encodeLogMessages notes)

process :: Request -> B.ByteString -> IO ()
process ReadLatex input =
  let opts = def { readerExtensions = getDefaultExtensions "latex" }
      source = tabFilter 4 . T.filter (/= '\r') . T.dropWhile (== '\xfeff') $ decodeUtf8 input
  in run (encode <$> readLaTeX opts [("/stdin" :: FilePath, source)])
process (WriteMarkdown github standalone) input = do
  doc <- either fail pure (eitherDecodeStrict' input)
  template <- if standalone
    then Just <$> (compileTemplate "" "$if(titleblock)$\n$titleblock$\n\n$endif$\n$body$\n" >>= either fail pure)
    else pure Nothing
  let gfm = getDefaultExtensions "gfm"
      opts = def
        { writerExtensions = if github then gfm else disableExtension Ext_tex_math_gfm gfm
        , writerWrapText = WrapNone
        , writerSyntaxMap = mempty
        , writerTemplate = template
        }
  run $ do
    body <- writeCommonMark opts doc
    pure (BL.fromStrict (encodeUtf8 (T.stripEnd body <> "\n")))

-- Same WASI calling convention as pandoc-wasm/core. The JS caller allocates
-- the options, then we take ownership of them and use its in-memory files.
foreign export ccall "convert" convert :: Ptr CChar -> Int -> IO ()

convert :: Ptr CChar -> Int -> IO ()
convert ptr len = E.handle reportError $ do
  args <- B.packCStringLen (ptr, len) `E.finally` free ptr
  request <- either fail pure (eitherDecodeStrict' args)
  B.readFile "/stdin" >>= process request
  where reportError (e :: E.SomeException) =
          B.writeFile "/stderr" (encodeUtf8 (T.pack (E.displayException e)))

main :: IO ()
main = pure ()
