export type TalkStage='load_map'|'select_pages'|'prepare_selected_pdf'|'prepare_full_pdf'|'generate_answer'|'save_conversation';
export function describeTalkFailure(error:unknown,stage:TalkStage) {
 const e=error instanceof Error?error:null;
 const details=error && typeof error==='object'?error as Record<string,unknown>:{};
 let httpStatus=typeof details.status==='number'&&Number.isInteger(details.status)&&details.status>=400&&details.status<=599?details.status:undefined;
 const providerStatus=typeof details.providerStatus==='string'&&/^[A-Za-z_]{1,64}$/.test(details.providerStatus)?details.providerStatus:undefined;
 const requestId=typeof details.requestId==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(details.requestId)?details.requestId:undefined;
 let code='unexpected_error',message='The request could not be completed. Check the server logs for the failure stage.',status=502;
 if(e?.name==='TimeoutError'){code='timeout';message=stage==='select_pages'?'Finding relevant pages timed out. Try again or use the whole file.':'The request timed out. Try again.';status=504;}
 else if(e?.name==='AbortError'){code='interrupted';message='The request was interrupted before it completed.';}
 else if(e?.name==='NativeProviderError'&&httpStatus){
  code='provider_error';
  if(httpStatus===401||httpStatus===403)message=`The model provider rejected access (HTTP ${httpStatus}). Check the API key and model access.`;
  else if(httpStatus===402){code='provider_billing';message='The model provider reported a billing or payment problem (HTTP 402). Check the API project’s credits and billing settings.';}
  else if(httpStatus===404)message='The model provider could not find the model or file (HTTP 404).';
  else if(httpStatus===429)message='The model provider reported a rate limit or quota issue (HTTP 429).';
  else message=`The model provider returned HTTP ${httpStatus}. Check model settings and provider availability.`;
 } else if(e?.name==='NativeCompletionError'){
  code=details.reason==='blocked'?'provider_blocked':details.reason==='output_limit'?'output_limit':'provider_incomplete';
  message=code==='provider_blocked'?'The model provider blocked or refused the response.':code==='output_limit'?'The model reached its output limit before completing the response.':'The model provider returned an incomplete response.';
 } else if(e?.name==='MapGenerationError'){
  code='invalid_map';message='The saved file map is invalid or incomplete. Try recreating the map.';
 } else if(e?.message==='Provider stream interrupted'){code='provider_stream_interrupted';message='The model provider ended the stream before completing the response. Retry the request.';
 } else if(e?.message==='Provider stream failed'){code='provider_stream_error';message='The model provider reported an error while streaming. Retry the request.';
 } else if(e?.message==='Empty provider response'){code='provider_empty';message='The model provider returned an empty response. Retry or choose another model.';
 } else if(stage==='select_pages'&&e instanceof SyntaxError){code='invalid_selection_json';message='The model returned invalid JSON while selecting pages. Try again or choose a different model.';}
 else if(stage==='select_pages'&&e?.message==='Invalid page selection'){code='invalid_page_selection';message='The model selected invalid page-map entries. Try again or choose a different model.';}
 else if(stage==='select_pages'&&e?.message==='Domain map is incomplete'){code='invalid_map';message='The saved file map is incomplete. Try recreating the map.';}
 else if(stage==='prepare_selected_pdf'||stage==='prepare_full_pdf'){
  code='pdf_preparation_failed';const match=e?.message.match(/^(?:OpenAI|Anthropic|Gemini) upload (?:could not start|failed) \(HTTP (\d{3})\)$/);if(match)httpStatus=Number(match[1]);
  message=match?`The PDF could not be prepared at the provider (HTTP ${match[1]}).`:'The PDF could not be prepared for the selected model. Check provider access and retry.';
 } else if(stage==='save_conversation'){code='save_failed';message='The answer was received, but the conversation could not be saved.';status=500;}
 else if(e instanceof TypeError){code='connection_error';message='Could not connect to the model provider or process its response. Retry or check provider connectivity.';}
 return {code,message,status,httpStatus,providerStatus,requestId};
}
