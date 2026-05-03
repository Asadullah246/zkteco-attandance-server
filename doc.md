I want to create a simple backend with node/express. it should have those features:
- it will communiticate with attendance device like zkteco. we can have  some html file inside the node js that will give a web interface to give some works to this device like:
-- add new user
-- remove user
-- update user
-- get attendance data/log when anyone attendance in the device.
-- etc.

the communication system should be the push system from the device to our server. is this best idea or you have better idea? the current saas applciations, zkteco own apps use which method to communitcate with the devices ?

for now, you can save the data from the device to a local json file. later i will change it to a database.

questions others: currently in our setup, we have isnalled and connexted the bio time software. this app run on browser 127.0.0.1:1020 this type url. and currentlyit is active with the device, so if we run our applciation with this port, and close this applciation, do we need any chagnes in the device ?







