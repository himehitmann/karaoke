// The key is specific to the media reader. No platform or hosting credentials
// are accepted from the client. A missing configuration fails closed.
export async function allowed(request,expected){
  if(!/^[a-f0-9]{64}$/.test(expected||""))return false;
  const token=/^Bearer ([\w-]{43})$/.exec(request.headers.get("authorization")||"")?.[1];
  if(!token)return false;
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
  const hex=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
  return expected===hex
}
