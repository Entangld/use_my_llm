export class MapGenerationError extends Error {
 constructor(public code:string,message:string){super(message);this.name='MapGenerationError';}
}
export function mapProviderFailure(status:number,providerMessage?:string):MapGenerationError {
 const message=providerMessage??'';
 if(/context.{0,35}(length|window|limit)|maximum context|too many (input )?tokens|input.{0,30}(too (long|large)|token limit)/i.test(message))return new MapGenerationError('input_too_large','The provider rejected the PDF because the request exceeds the model’s input or context limit. Try a model with a larger context window or a smaller PDF.');
 if(/max(?:imum)?[_ ](?:output[_ ]?)?tokens|output.{0,30}(too (large|long)|limit)/i.test(message))return new MapGenerationError('output_limit_invalid','The provider rejected the requested output-token limit. Try a model that supports the configured output length.');
 if(/(json schema|structured output|response.?format).{0,60}(unsupported|not support|invalid|too complex)|unsupported.{0,30}(json|schema|structured)/i.test(message))return new MapGenerationError('schema_unsupported','The provider rejected the structured-output format. Try a model that supports JSON schema.');
 if(status===401||status===403)return new MapGenerationError('provider_auth',`The provider rejected authentication or access (HTTP ${status}). Check its API key and access to the selected model.`);
 if(status===404)return new MapGenerationError('provider_not_found','The provider could not find the selected model or PDF (HTTP 404). Check the model identifier and provider file.');
 if(status===429)return new MapGenerationError('provider_rate_limit','The provider rejected the request because of a rate limit or quota (HTTP 429). Check the provider account and retry later.');
 if(status>=500)return new MapGenerationError('provider_unavailable',`The provider returned a server error (HTTP ${status}). Retry later.`);
 return new MapGenerationError('provider_rejected',`The provider rejected the map request (HTTP ${status}). Check the model’s PDF and structured-output support, and its input and output limits.`);
}
export function mapFailureMessage(error:unknown,stage:'file'|'model'|'save'):string {
 if(error instanceof MapGenerationError)return error.message;
 if(error instanceof Error&&error.name==='TimeoutError')return stage==='file'?'Preparing the PDF at the provider timed out. Retry the request.':'The model request timed out before returning the complete map. Try a faster model or a smaller PDF.';
 if(error instanceof Error&&error.name==='AbortError')return 'The map request was interrupted before it completed. Retry to start a new request.';
 if(stage==='file') {
  const status=error instanceof Error?error.message.match(/(?:OpenAI|Anthropic|Gemini) upload (?:could not start|failed) \(HTTP (\d+)\)/)?.[1]:undefined;
  return status?`The PDF could not be uploaded to the provider (HTTP ${status}). Check provider access and retry.`:'The PDF could not be prepared at the provider. Check that the file and provider are available, then retry.';
 }
 if(stage==='save')return 'The model returned page entries, but they could not be saved to the database. Previous turns remain saved. Check the database connection and retry.';
 if(error instanceof TypeError)return 'Could not connect to the model provider or read its response. Check provider connectivity and retry.';
 return 'The model request failed before a usable map was returned. Check the server logs for the failure stage and retry.';
}
